import { ALL_VEHICLES, bit, type Edit } from './sim/types';
/** Ready-made ideas people can open with one tap, then test or change. */
export interface Example { id: string; title: string; about: string; area: string; edits: Edit[] }
const PRIVATE = bit('car') | bit('motorcycle');
export const EXAMPLES: Example[] = [
  { id: 'makati-oneway', title: 'Everything in Makati one-way', about: 'Every two-way street in Makati becomes one-way, with neighbouring streets running opposite ways. Dead ends and only-ways-out stay two-way so nobody is trapped.', area: 'makati', edits: [
    { id: 1, type: 'oneway', target: 'in:Makati', dir: 1 }] },
  { id: 'mckinley', title: 'McKinley Road one-way to Ayala', about: 'Every lane of McKinley Road runs from BGC to EDSA and Ayala. Drivers going the other way find another road.', area: 'mckinley', edits: [
    { id: 1, type: 'oneway', target: 'road:McKinley Road', dir: 1 }] },
  { id: 'mckinley-bgc', title: 'McKinley Road one-way to BGC', about: 'The same idea the other way round: every lane runs from EDSA and Ayala into BGC.', area: 'mckinley', edits: [
    { id: 1, type: 'oneway', target: 'road:McKinley Road', dir: -1 }] },
  { id: 'lawton', title: 'Lawton Avenue to the C-5 bridge', about: 'A new bridge road along the Pasig River, from Lawton Avenue to the C-5 Bagong Ilog Bridge.', area: 'bgc-c5', edits: [
    { id: 1, type: 'add', kind: 'bridge', lanes: 4, speed: 50, curve: true, mask: ALL_VEHICLES, pts: [{ p: [121.05437, 14.5645], on: '425382122000:0' }, { p: [121.05452, 14.56462] }, { p: [121.05756, 14.56452] }, { p: [121.0584, 14.56453] }, { p: [121.05936, 14.56406] }, { p: [121.0612, 14.5626] }, { p: [121.0625, 14.56172] }, { p: [121.0636, 14.56118] }, { p: [121.065, 14.5607] }, { p: [121.06602, 14.56049], on: '13853157030:0' }] }] },
  { id: 'c5north', title: 'Finish NLEX Segment 8.2 down to C-5', about: 'The skyway still being built from Mindanao Avenue, finished and carried on above Luzon Avenue until it meets C-5. It would clear about 2,236 buildings.', area: 'c5-north', edits: [
    { id: 1, type: 'add', kind: 'skyway', lanes: 4, speed: 80, curve: true, mask: ALL_VEHICLES & ~bit('tricycle'), pts: [{ p: [121.02497, 14.69338], on: '9471491001:0' }, { p: [121.0343, 14.69353] }, { p: [121.0464, 14.69353] }, { p: [121.0655, 14.69353] }, { p: [121.0682, 14.69353] }, { p: [121.0693, 14.6931] }, { p: [121.0698, 14.6923] }, { p: [121.0698, 14.6867] }, { p: [121.0696, 14.6826] }, { p: [121.0694, 14.6805] }, { p: [121.06934, 14.6789] }, { p: [121.0692, 14.6757] }, { p: [121.0691, 14.6737] }, { p: [121.0686, 14.67052], on: '13853176019:0' }] }] },
  { id: 'ortigas', title: 'A second bridge beside Ortigas Bridge', about: 'A new Marikina River bridge beside The Grove, and Eagle Street made twice as wide.', area: 'ortigas-c5', edits: [
    { id: 1, type: 'add', kind: 'bridge', lanes: 4, speed: 40, pts: [{ p: [121.08204, 14.58785], on: '453677114000:4' }, { p: [121.0839, 14.5882], on: '1110164408000:1' }], mask: ALL_VEHICLES },
    { id: 2, type: 'lanes', target: '453677114000:0', lanes: 4 }, { id: 3, type: 'lanes', target: '453677114000:2', lanes: 4 }, { id: 4, type: 'lanes', target: '453677114000:4', lanes: 4 },
    { id: 5, type: 'lanes', target: 'road:Eagle Street', lanes: 8 }] },
  { id: 'nuvali', title: 'Bypass behind QualiMed for SM Nuvali', about: 'Private vehicles take a new road. Jeepneys, tricycles, buses and trucks keep this stretch of Santa Rosa-Tagaytay Road.', area: 'nuvali', edits: [
    { id: 1, type: 'add', kind: 'road', lanes: 4, speed: 40, curve: true, mask: PRIVATE, pts: [{ p: [121.05375, 14.23224], on: '894226888000:0' }, { p: [121.0534, 14.2312] }, { p: [121.0522, 14.2306] }, { p: [121.05067, 14.22936], on: '13853700057:3' }] },
    ...[0, 1, 3].map((k): Edit => ({ id: 2 + k, type: 'limit', target: `13853700057:${k}`, mask: ALL_VEHICLES & ~PRIVATE }))] },
  { id: 'circuit', title: 'Bike and foot bridge to Circuit Makati', about: 'A walking and cycling bridge over the Pasig River, from the corner of Riverfront and Symphony Drive, with two landings on J. P. Rizal Street in Mandaluyong.', area: 'makati-circuit', edits: [
    { id: 1, type: 'add', kind: 'path', lanes: 1, speed: 15, curve: true, pts: [{ p: [121.0212, 14.57608], on: '330800821005:1' }, { p: [121.02195, 14.57695] }, { p: [121.02199, 14.57789], on: '612314867002:7' }] },
    { id: 2, type: 'add', kind: 'path', lanes: 1, speed: 15, curve: true, pts: [{ p: [121.02195, 14.57695], on: 'n1' }, { p: [121.0228, 14.5768] }, { p: [121.02383, 14.57657], on: '29373833002:0' }] }] },
  { id: 'ust', title: 'The missing bridge to UST Santa Rosa', about: 'Joins the road that stops at the river in Eton City to the road beside the campus.', area: 'nuvali', edits: [
    { id: 1, type: 'add', kind: 'bridge', lanes: 2, speed: 40, mask: ALL_VEHICLES, pts: [{ p: [121.09095, 14.25594], on: '889454745000:0' }, { p: [121.09117, 14.25459], on: '863338089000:0' }] }] },
  { id: 'balintawak-uturn', title: 'Close the EDSA U-turns near Walter Mart', about: 'The two U-turn openings on EDSA between Balintawak and Muñoz are closed. Drivers have to turn back somewhere else.', area: 'balintawak-circle', edits: [
    { id: 1, type: 'close', target: '1055616890000:0' }, { id: 2, type: 'close', target: '1055616891000:0' }] },
  { id: 'balintawak-move', title: 'Move the EDSA U-turns closer to Balintawak', about: 'The two U-turn openings near Walter Mart close, and one new U-turn slot opens about 500 metres west.', area: 'balintawak-circle', edits: [
    { id: 1, type: 'close', target: '1055616890000:0' }, { id: 2, type: 'close', target: '1055616891000:0' }, { id: 3, type: 'uturn', at: { p: [121.0095, 14.6574], on: '12423260002:6' } }] },
  { id: 'balintawak-tunnel', title: 'A tunnel from Balintawak to QC Circle', about: 'A four-lane tunnel under everything, from EDSA in Balintawak to the Elliptical Road.', area: 'balintawak-circle', edits: [
    { id: 1, type: 'add', kind: 'tunnel', lanes: 4, speed: 60, curve: true, mask: ALL_VEHICLES & ~bit('tricycle'), pts: [{ p: [121.0065, 14.657354], on: '12423260002:2' }, { p: [121.0145, 14.6563] }, { p: [121.03, 14.6535] }, { p: [121.04, 14.6525] }, { p: [121.046625, 14.652952], on: '12356923023:0' }] }] },
];
