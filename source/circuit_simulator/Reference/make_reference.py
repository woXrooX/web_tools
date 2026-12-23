"""
circuit_simulator: writes ../JavaScript/Reference.js from the ngspice netlists in this folder.

Usage: python3 make_reference.py /path/to/ngspice

Every *.cir file here runs in ngspice batch mode in a scratch folder.
A transient netlist ends with "wrdata out.txt <vectors>". Its results are resampled linearly onto a grid of
grid_points equal steps from 0 to TSTOP. Each netlist sets TMAX (the 4th .tran field) to TSTOP / 1000 or less,
so ngspice's own points are dense and the linear resampling error is far below the test tolerances.
An operating-point netlist prints its vectors with "set numdgt=12" and "print".
A DC sweep netlist (roadmap steps 3.3 and 3.4) ends with "wrdata out.txt <vectors>" after "set numdgt=12": every
point is kept as ngspice wrote it, 13 significant digits, with the swept value, for one source or temperature or
for two, the first inside the second (".dc V1 0 3 0.05 temp -40 85 25"): its rows run through the inner values once
for each outer one.
A netlist with "meas" lines (roadmap step 6.2) runs its own analyses in its .control section, and every name that it
measures or prints is kept with the value that ngspice printed for it.
The netlist text, the ngspice version line and the vectors go into Reference.js, so every reference states
exactly what produced it (protocol: "VALIDATION").
"""

import datetime
import json
import os
import re
import subprocess
import sys
import tempfile

grid_points = 401
here = os.path.dirname(os.path.abspath(__file__))
target = os.path.join(here, "..", "JavaScript", "Reference.js")


def spice_number(text):
	# SPICE number suffixes (ngspice user's manual, "Numbers"): note M is milli and MEG is mega in SPICE.
	scales = {"t": 1e12, 'g': 1e9, "meg": 1e6, 'k': 1e3, "mil": 25.4e-6, 'm': 1e-3, 'u': 1e-6, 'n': 1e-9, 'p': 1e-12, 'f': 1e-15}
	match = re.match(r"^([+-]?[\d.]+(?:e[+-]?\d+)?)([a-z]*)", text.lower())
	number = float(match.group(1))
	suffix = match.group(2)
	for key in ["meg", "mil", 't', 'g', 'k', 'm', 'u', 'n', 'p', 'f']:
		if suffix.startswith(key):
			return number * scales[key]
	return number


def version(binary):
	output = subprocess.run([binary, "-v"], capture_output=True, text=True).stdout
	for line in output.splitlines():
		if "ngspice-" in line:
			return line.strip(" *")
	return output.strip()


def run(binary, netlist):
	with tempfile.TemporaryDirectory() as work:
		result = subprocess.run([binary, "-b", netlist], cwd=work, capture_output=True, text=True)
		if result.returncode != 0:
			raise RuntimeError(netlist + ": ngspice failed\n" + result.stdout + result.stderr)
		data = None
		path = os.path.join(work, "out.txt")
		if os.path.exists(path):
			with open(path) as file:
				data = [[float(value) for value in line.split()] for line in file if line.strip()]
		return data, result.stdout


def resample(times, values, stop, count):
	grid = []
	index = 0
	for step in range(count):
		time = stop * step / (count - 1)
		while index < len(times) - 2 and times[index + 1] < time:
			index += 1
		left = times[index]
		right = times[index + 1]
		share = 0 if right == left else (time - left) / (right - left)
		share = min(1, max(0, share))
		grid.append(values[index] + (values[index + 1] - values[index]) * share)
	return grid


def main():
	if len(sys.argv) != 2:
		print("usage: python3 make_reference.py /path/to/ngspice")
		sys.exit(1)
	binary = sys.argv[1]
	references = {}
	for name in sorted(os.listdir(here)):
		if not name.endswith(".cir"):
			continue
		path = os.path.join(here, name)
		with open(path) as file:
			netlist = file.read()
		key = name[:-4]
		data, output = run(binary, path)
		sweep = re.search(r"^\.dc[ \t]+(\S+)[ \t]+(\S+)[ \t]+(\S+)[ \t]+(\S+)(?:[ \t]+(\S+)[ \t]+(\S+)[ \t]+(\S+)[ \t]+(\S+))?[ \t]*$", netlist, re.MULTILINE | re.IGNORECASE)
		if sweep:
			vectors = re.search(r"^wrdata\s+\S+\s+(.+)$", netlist, re.MULTILINE).group(1).split()
			def sweep_of(name, start, stop, step):
				start, stop, step = spice_number(start), spice_number(stop), spice_number(step)
				return {"name": name, "start": start, "stop": stop, "step": step, "points": int(round((stop - start) / step)) + 1}
			inner = sweep_of(*sweep.group(1, 2, 3, 4))
			outer = sweep_of(*sweep.group(5, 6, 7, 8)) if sweep.group(5) else None
			expected = inner["points"] * (outer["points"] if outer else 1)
			if len(data) != expected:
				raise SystemExit(name + ": " + str(len(data)) + " rows, not " + str(expected))
			# wrdata writes the swept value before every vector.
			columns = {}
			for position, vector in enumerate(vectors):
				columns[vector] = [row[2 * position + 1] for row in data]
			references[key] = {"analysis": "dc", "inner": inner, "outer": outer, "swept": [row[0] for row in data], "values": columns, "netlist": netlist}
			continue
		measured = re.findall(r"^meas\s+\S+\s+(\S+)", netlist, re.MULTILINE)
		if measured:
			for printed in re.findall(r"^print\s+(.+)$", netlist, re.MULTILINE):
				measured += printed.split()
			values = {}
			for vector in measured:
				match = re.search(r"^" + re.escape(vector) + r"\s*=\s*(\S+)", output, re.MULTILINE | re.IGNORECASE)
				if not match:
					raise SystemExit(name + ": no value for " + vector)
				values[vector.replace("const.", '')] = float(match.group(1))
			references[key] = {"analysis": "meas", "values": values, "netlist": netlist}
			continue
		transient = re.search(r"^\.tran\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S+)", netlist, re.MULTILINE | re.IGNORECASE)
		if transient:
			vectors = re.search(r"^wrdata\s+\S+\s+(.+)$", netlist, re.MULTILINE).group(1).split()
			stop = spice_number(transient.group(2))
			max_step = spice_number(transient.group(4))
			# wrdata writes a time column before every vector.
			times = [row[0] for row in data]
			columns = {}
			for position, vector in enumerate(vectors):
				values = [row[2 * position + 1] for row in data]
				columns[vector] = [float("%.9g" % value) for value in resample(times, values, stop, grid_points)]
			references[key] = {"analysis": "tran", "stop": stop, "max_step": max_step, "points": grid_points, "values": columns, "netlist": netlist}
			continue
		vectors = re.search(r"^print\s+(.+)$", netlist, re.MULTILINE).group(1).split()
		values = {}
		for vector in vectors:
			match = re.search(r"^" + re.escape(vector) + r"\s*=\s*(\S+)", output, re.MULTILINE | re.IGNORECASE)
			values[vector] = float(match.group(1))
		references[key] = {"analysis": "op", "values": values, "netlist": netlist}

	header = {
		"simulator": version(binary),
		"build": "ngspice-47 (git tag ngspice-47, commit a80f6e3e95d51534905b1f23410a951802666656), built from source with XSPICE, CIDER and OSDI disabled. One local build fix: without XSPICE, src/include/ngspice/optdefs.h lacks OPT_ENH_RSHUNT, which cktsopt.c names only to print a warning for the rshunt option; it is declared for the build. It does not touch any analysis.",
		"constants": "ngspice-47 uses CODATA 2014 values (k = 1.38064852e-23 J/K, q = 1.6021766208e-19 C, src/include/ngspice/const.h). Its thermal voltage differs from the exact SI value by 3.4e-7 relative, far below every tolerance here.",
		"resampling": "Transient vectors are resampled linearly onto " + str(grid_points) + " equal steps from 0 to TSTOP. TMAX is at most TSTOP / 1000.",
		"sweeps": "DC sweeps are kept point for point, as ngspice wrote them with numdgt 12, with tolerances of RELTOL 1e-9, VNTOL 1e-12 V and ABSTOL 1e-15 A, so its points are converged far beyond the comparison: at SPICE's default RELTOL, ngspice's .dc points can sit 3e-4 of their value from the exact answer.",
		"generated": datetime.date.today().isoformat()
	}
	lines = []
	lines.append("/*")
	lines.append("\tcircuit_simulator: reference results from ngspice, for the validation tests in Validation.js.")
	lines.append("\tGenerated by Reference/make_reference.py from the netlists in Reference/. Do not edit by hand: change a netlist and run it again.")
	lines.append("\tLoaded only when the validation panel opens.")
	lines.append("*/")
	lines.append("class Reference {")
	lines.append("\t/////////////////////////// Static")
	lines.append('')
	lines.append("\t/////////// Variables")
	lines.append('')
	lines.append("\tstatic source = " + json.dumps(header, ensure_ascii=False) + ';')
	lines.append('')
	lines.append("\tstatic data = " + json.dumps(references, ensure_ascii=False, separators=(", ", ": ")) + ';')
	lines.append('}')
	with open(target, 'w') as file:
		file.write("\n".join(lines) + "\n")
	print("wrote", os.path.normpath(target), "with", ", ".join(sorted(references)))


main()
