/** City sounds (CC0, see public/sounds/SOURCES.md). Off until someone turns them on, and only downloaded then.
 *  The files end in .snd because download managers on people's computers grab .mp3, .ogg and .bin files and open a window for each. */
const got = new Map<string, Promise<string>>();
const file = (name: string, kind: string) => { let f = got.get(name); if (!f) { f = fetch(`./sounds/${name}.snd`).then(async (r) => { if (!r.ok) throw new Error(`${name}: ${r.status}`); return URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: kind })); }); f.catch(() => got.delete(name)); got.set(name, f); } return f; };
type Loop = 'traffic' | 'rain' | 'construction'; type Shot = 'click' | 'jeepney_horn' | 'success';
export class Sound {
  on = false; private loops = new Map<Loop, HTMLAudioElement>(); private want: Record<Loop, number> = { traffic: 0, rain: 0, construction: 0 }; private works = 0;
  constructor() { document.addEventListener('visibilitychange', this.mix); }
  toggle(on: boolean) { this.on = on; this.mix(); }
  /** How loud a background sound should be, from 0 to 1. */
  level(name: Loop, v: number) { if (this.want[name] !== v) { this.want[name] = v; this.mix(); } }
  once(name: Shot, volume = 0.5) { if (!this.on) return; void file(name, 'audio/mpeg').then((url) => { const a = new Audio(url); a.volume = volume; return a.play(); }).catch(() => {}); }
  build(ms: number) { clearTimeout(this.works); this.level('construction', 0.4); this.works = window.setTimeout(() => this.level('construction', 0), ms); }
  close() { document.removeEventListener('visibilitychange', this.mix); clearTimeout(this.works); for (const a of this.loops.values()) a.pause(); this.loops.clear(); }
  private mix = () => {
    for (const name of Object.keys(this.want) as Loop[]) {
      const v = this.on && !document.hidden ? this.want[name] : 0; let a = this.loops.get(name); if (!a) { if (!v) continue; const made = new Audio(); a = made; made.loop = true; this.loops.set(name, made); void file(`${name}_loop`, 'audio/ogg').then((url) => { made.src = url; this.mix(); }).catch(() => {}); }
      a.volume = v; if (v && a.src && a.paused) void a.play().catch(() => {}); else if (!v) a.pause();
    }
  };
}
