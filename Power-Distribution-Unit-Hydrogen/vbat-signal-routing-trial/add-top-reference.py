import pcbnew as p,json,shutil
from pathlib import Path
r=Path(r'C:\Users\sebza\Documents\PDU-Astra-20260911');src=r/'combined-route-trial';out=r/'top-reference-trial'
if out.exists():raise RuntimeError('Preserve existing top reference trial')
shutil.copytree(src,out,ignore=shutil.ignore_patterns('*.lck','*.bak','*-backups','.history','.git'));path=out/'Power Distribution Unit.kicad_pcb';b=p.LoadBoard(str(path));nets=b.GetNetsByName()
main=[(19.5,19.5),(211.5,19.5),(211.5,97.5),(188,97.5),(188,151.5),(19.5,151.5)];iso=[(195.75,98.5),(211.5,98.5),(211.5,151.5),(195.75,151.5)]
for net,pts in [('GND',main),('CAN_GND',iso)]:
 z=p.ZONE(b);z.SetLayer(p.F_Cu);z.SetNetCode(nets[net].GetNetCode());z.SetLocalClearance(p.FromMM(.25));z.SetMinThickness(p.FromMM(.2));z.SetPadConnection(p.ZONE_CONNECTION_THERMAL);z.SetThermalReliefGap(p.FromMM(.3));z.SetThermalReliefSpokeWidth(p.FromMM(.4));z.SetAssignedPriority(0);poly=z.Outline();poly.NewOutline()
 for x,y in pts:poly.Append(p.FromMM(x),p.FromMM(y))
 b.Add(z)
for f in b.GetFootprints():
 ref=f.GetReference()
 if (ref.startswith('C') and ref[1:].isdigit() and 300<=int(ref[1:])<=399) or ref in ['U100','U101','U102']:
  for pad in f.Pads():
   if pad.GetNetname()=='GND':pad.SetLocalZoneConnection(p.ZONE_CONNECTION_FULL)
p.ZONE_FILLER(b).Fill(b.Zones());p.SaveBoard(str(path),b);b.BuildConnectivity();c=b.GetConnectivity();c.RecalculateRatsnest();print('opens',c.GetUnconnectedCount(False))
