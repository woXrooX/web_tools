"""
circuit_simulator: checks that the LM741 netlists here, whose two POLY sources are written as B sources, are National's
file (roadmap step 4.2): runs both with the file exactly as National wrote it, ../Models/LM741.MOD, in an ngspice built
with XSPICE, which reads POLY, and compares every printed value with the plain build's.

Usage: python3 check_opamp.py /path/to/ngspice /path/to/ngspice-with-xspice
"""

import os
import re
import subprocess
import sys
import tempfile

here = os.path.dirname(os.path.abspath(__file__))


def run(binary, text):
	with tempfile.TemporaryDirectory() as work:
		path = os.path.join(work, "circuit.cir")
		with open(path, 'w') as file:
			file.write(text)
		result = subprocess.run([binary, "-b", path], cwd=work, capture_output=True, text=True)
		if not os.path.exists(os.path.join(work, "out.txt")):
			raise SystemExit("ngspice failed:\n" + result.stdout + result.stderr)
		with open(os.path.join(work, "out.txt")) as file:
			return [[float(value) for value in line.split()] for line in file if line.strip()]


def interpolated(rows, time, column):
	for index in range(1, len(rows)):
		if rows[index][0] >= time:
			left, right = rows[index - 1], rows[index]
			return left[column] + (right[column] - left[column]) * (time - left[0]) / (right[0] - left[0])
	return rows[-1][column]


def main():
	if len(sys.argv) != 3:
		print("usage: python3 check_opamp.py /path/to/ngspice /path/to/ngspice-with-xspice")
		sys.exit(1)
	with open(os.path.join(here, "..", "Models", "LM741.MOD")) as file:
		original = file.read()
	for name in ["dc_opamp_inverting", "opamp_step"]:
		with open(os.path.join(here, name + ".cir")) as file:
			netlist = file.read()
		written = re.sub(r"\.SUBCKT[\s\S]*?\.ENDS", lambda match: original, netlist)
		plain = run(sys.argv[1], netlist)
		xspice = run(sys.argv[2], written)
		worst = 0
		for row in plain:
			for column in range(1, len(row), 2):
				if name == "dc_opamp_inverting":
					other = xspice[plain.index(row)][column]
				else:
					other = interpolated(xspice, row[0], column)
				worst = max(worst, abs(other - row[column]))
		print(name + ": largest difference " + "%.3g" % worst + " over " + str(len(plain)) + " points")


main()
