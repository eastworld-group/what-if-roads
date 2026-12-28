"""Reads one theme/type of Overture Maps for a box. Only the parts of the files that touch the box are downloaded."""
import os, time
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlparse
import pyarrow as pa, pyarrow.compute as pc, pyarrow.parquet as pq
from pyarrow import fs

RELEASE = os.environ.get('OVERTURE_RELEASE', '2026-12-16.0')
proxy = urlparse(os.environ.get('HTTPS_PROXY') or '')
opts = {'proxy_options': {'scheme': proxy.scheme, 'host': proxy.hostname, 'port': proxy.port, **({'username': proxy.username, 'password': proxy.password} if proxy.username else {})}} if proxy.hostname else {}
ca = os.environ.get('SSL_CERT_FILE') or os.environ.get('REQUESTS_CA_BUNDLE')
if ca: fs.initialize_s3(fs.S3LogLevel.Off); opts['tls_ca_file_path'] = ca
s3 = fs.S3FileSystem(anonymous=True, region='us-west-2', **opts)


def fetch(theme, kind, box, cols=None):
    t = fetch_table(theme, kind, box, cols)
    return t.to_pylist() if t is not None else []

def fetch_table(theme, kind, box, cols=None):
    s, w, n, e = box
    root = f'overturemaps-us-west-2/release/{RELEASE}/theme={theme}/type={kind}'
    files = [f.path for f in s3.get_file_info(fs.FileSelector(root)) if f.path.endswith('.parquet')]
    def read(path):
        f = pq.ParquetFile(s3.open_input_file(path), pre_buffer=True)
        names = [f.metadata.schema.column(i).path for i in range(f.metadata.num_columns)]
        ix = {k: names.index(f'bbox.{k}') for k in ('xmin', 'xmax', 'ymin', 'ymax')}
        keep = []
        for g in range(f.metadata.num_row_groups):
            st = {k: f.metadata.row_group(g).column(i).statistics for k, i in ix.items()}
            if any(v is None for v in st.values()) or (st['xmin'].min <= e and st['xmax'].max >= w and st['ymin'].min <= n and st['ymax'].max >= s):
                keep.append(g)
        if not keep: return None
        t = f.read_row_groups(keep, columns=(cols + ['bbox']) if cols else None)
        b = lambda k: pc.struct_field(t['bbox'], k)
        return t.filter(pc.and_(pc.and_(pc.less_equal(b('xmin'), e), pc.greater_equal(b('xmax'), w)), pc.and_(pc.less_equal(b('ymin'), n), pc.greater_equal(b('ymax'), s))))
    t0 = time.time()
    with ThreadPoolExecutor(12) as ex: parts = [t for t in ex.map(read, files) if t is not None and t.num_rows]
    print(f'  {theme}/{kind}: {sum(p.num_rows for p in parts)} rows in {time.time() - t0:.0f}s', flush=True)
    return pa.concat_tables(parts, promote_options='default') if parts else None
