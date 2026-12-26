// Short, shared reflections. The direct signal stays on its own bus.
import("stdfaust.lib");
tap(ms) = @(int(ms * ma.SR / 1000));
wall = fi.highpass(2, 290) : fi.lowpass(2, 6300);
left = wall <: tap(8.7)*0.63, tap(19.3)*0.37, tap(33.9)*-0.24 :> _;
right = wall <: tap(11.4)*0.61, tap(15.7)*-0.33, tap(28.3)*0.29 :> _;
process(l,r) = left(l*0.7+r*0.3), right(r*0.7+l*0.3);
