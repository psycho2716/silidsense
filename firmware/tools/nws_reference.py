#!/usr/bin/env python3
"""Independent reference for the US NWS heat index equation
(https://www.wpc.ncep.noaa.gov/html/heatindex_equation.shtml), worked in
Fahrenheit exactly as the NWS page describes. Used to generate the expected
values in firmware/test/test_core/test_heat_index.cpp (20 pairs)."""
import math, sys

def nws_hi_f(t, rh):
    simple = 0.5 * (t + 61.0 + ((t - 68.0) * 1.2) + (rh * 0.094))
    if (simple + t) / 2.0 < 80.0:
        return simple
    hi = (-42.379 + 2.04901523 * t + 10.14333127 * rh - 0.22475541 * t * rh
          - 0.00683783 * t * t - 0.05481717 * rh * rh + 0.00122874 * t * t * rh
          + 0.00085282 * t * rh * rh - 0.00000199 * t * t * rh * rh)
    if rh < 13 and 80 <= t <= 112:
        hi -= ((13 - rh) / 4) * math.sqrt((17 - abs(t - 95.0)) / 17)
    elif rh > 85 and 80 <= t <= 87:
        hi += ((rh - 85) / 10) * ((87 - t) / 5)
    return hi

def hi_c(tc, rh):
    return (nws_hi_f(tc * 9 / 5 + 32, rh) - 32) * 5 / 9

PAIRS = [(20,50),(25,40),(26,80),(27,60),(28,65),(29,90),(30,50),(30,75),(31,88),
         (32,60),(32,70),(32,80),(33,69),(34,55),(35,10),(35,50),(36,40),(38,30),(40,8),(41,45)]
if __name__ == "__main__":
    for t, rh in PAIRS:
        print(f"  {{{t:.1f}f, {rh:.1f}f, {hi_c(t, rh):.4f}}},")
