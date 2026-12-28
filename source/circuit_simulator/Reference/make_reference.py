"""
circuit_simulator: writes ../JavaScript/Reference.js from the ngspice netlists in this folder.

Usage: python3 make_reference.py /path/to/ngspice /path/to/skywater-pdk-libs-sky130_fd_pr [name ...]

Every *.cir file here runs in ngspice batch mode in a scratch folder. With names, those of files here without .cir, only these
run, and Reference.js keeps what it has of the others.
A netlist with '.lib "SKY130/sky130.lib.spice" tt' (roadmap step 9.9) runs with the transistor models of SkyWater's kit SKY130, from the folder
combined_models/continuous of github.com/fossi-foundation/skywater-pdk-libs-sky130_fd_pr, set to ngspice as the kit asks (ngbehavior=hsa). Those of
every_corner run at each of its five process corners, the four others kept under their name and _ff, _ss, _sf or _fs.
A transient netlist ends with "wrdata out.txt <vectors>". Its results are resampled linearly onto a grid of
grid_points equal steps from 0 to TSTOP. Each netlist sets TMAX (the 4th .tran field) to TSTOP / 1000 or less,
so ngspice's own points are dense and the linear resampling error is far below the test tolerances.
An operating-point netlist prints its vectors with "set numdgt=12" and "print".
A DC sweep netlist (roadmap steps 3.3 and 3.4) ends with "wrdata out.txt <vectors>" after "set numdgt=12": every
point is kept as ngspice wrote it, 13 significant digits, with the swept value, for one source or temperature or
for two, the first inside the second (".dc V1 0 3 0.05 temp -40 85 25"): its rows run through the inner values once
for each outer one.
A frequency response netlist (".ac", roadmap step 8.1) ends with "wrdata out.txt <vectors>" after "set numdgt=12": every
vector is kept as ngspice wrote it, its real and its imaginary part at each frequency, 13 significant digits.
A noise netlist (".noise", roadmap step 8.4) ends with "wrdata out.txt onoise_spectrum inoise_spectrum" from its first plot and "print
all" from its second, whose totals over the range, each source's own too, are kept where they are not 0. All in V or A, or for each √Hz.
A netlist with "fourier <frequency> <vectors>" (roadmap step 8.3) in its .control section keeps what ngspice prints of the
last period of each vector: the amplitudes and phases of its harmonics, from the mean on, 12 digits with "set numdgt=12".
A netlist with "meas" lines (roadmap step 6.2) runs its own analyses in its .control section, and every name that it
measures or prints is kept with the value that ngspice printed for it.
The transients of with_gear (roadmap step 8.7) run a second time with method=gear among their options, which is kept under their name and _gear.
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
every_corner = ["chip_transistors"]
kit_line = re.compile(r'^\.lib "SKY130/(\S+)" (\w+)$', re.MULTILINE)
with_gear = ["bjt_every_parameter", "bjt_switch", "cmos_switch", "diode_recovery", "line_clamped", "opamp_step", "rlc_ramp", "stepper_run", "tank", "timer_astable", "transformer_converter"]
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


def run(binary, kit, netlist):
	with tempfile.TemporaryDirectory() as work:
		if kit_line.search(netlist):
			netlist = kit_line.sub(lambda found: '.lib "' + os.path.join(kit, "combined_models", "continuous", found.group(1)) + '" ' + found.group(2), netlist)
			with open(os.path.join(work, ".spiceinit"), 'w') as file:
				file.write("set ngbehavior=hsa\nset ng_nomodcheck\n")
		with open(os.path.join(work, "netlist.cir"), 'w') as file:
			file.write(netlist)
		result = subprocess.run([binary, "-b", "netlist.cir"], cwd=work, capture_output=True, text=True)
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


# What Reference.js holds now.
def kept():
	with open(target) as file:
		return json.loads(re.search(r"^\tstatic data = (.*);$", file.read(), re.MULTILINE).group(1))


def main():
	if len(sys.argv) < 3:
		print("usage: python3 make_reference.py /path/to/ngspice /path/to/skywater-pdk-libs-sky130_fd_pr [name ...]")
		sys.exit(1)
	binary, kit = sys.argv[1], os.path.abspath(sys.argv[2])
	names = sys.argv[3:]
	references = kept() if names else {}
	netlists = []
	for name in names:
		if not os.path.exists(os.path.join(here, name + ".cir")):
			raise SystemExit("There is no " + name + ".cir here.")
	for name in sorted(os.listdir(here)):
		if not name.endswith(".cir") or (names and name[:-4] not in names):
			continue
		with open(os.path.join(here, name)) as file:
			netlist = file.read()
		key = name[:-4]
		netlists.append((name, key, netlist))
		if key in with_gear:
			netlists.append((name, key + "_gear", re.sub(r"^\.options ", ".options method=gear ", netlist, count=1, flags=re.MULTILINE)))
		if key in every_corner:
			for corner in ["ff", "ss", "sf", "fs"]:
				netlists.append((name, key + '_' + corner, kit_line.sub(r'.lib "SKY130/\1" ' + corner, netlist)))
	for name, key, netlist in netlists:
		data, output = run(binary, kit, netlist)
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
		if re.search(r"^\.ac\s", netlist, re.MULTILINE | re.IGNORECASE):
			vectors = re.search(r"^wrdata\s+\S+\s+(.+)$", netlist, re.MULTILINE).group(1).split()
			# wrdata writes the frequency before the two parts of every vector.
			columns = {}
			for position, vector in enumerate(vectors):
				columns[vector] = {"real": [row[3 * position + 1] for row in data], "imaginary": [row[3 * position + 2] for row in data]}
			references[key] = {"analysis": "ac", "frequencies": [row[0] for row in data], "values": columns, "netlist": netlist}
			continue
		if re.search(r"^\.noise\s", netlist, re.MULTILINE | re.IGNORECASE):
			# wrdata writes the frequency before each of the two.
			totals = {}
			for vector, value in re.findall(r"^([io]noise_total\S*)\s*=\s*(\S+)", output, re.MULTILINE):
				if float(value):
					totals[vector] = float(value)
			references[key] = {"analysis": "noise", "frequencies": [row[0] for row in data], "values": {"onoise_spectrum": [row[1] for row in data], "inoise_spectrum": [row[3] for row in data]}, "totals": totals, "netlist": netlist}
			continue
		fourier = re.search(r"^fourier\s+(\S+)\s+(.+)$", netlist, re.MULTILINE | re.IGNORECASE)
		if fourier:
			transient = re.search(r"^\.tran\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S+)", netlist, re.MULTILINE | re.IGNORECASE)
			columns = {}
			for vector in fourier.group(2).split():
				# "Fourier analysis for v(3):", its settings, and a row per harmonic: number, frequency, magnitude, phase and both by the first's.
				told = output.lower().split("fourier analysis for " + vector.lower() + ':')[1].split("fourier analysis for ")[0]
				rows = re.findall(r"^\s*(\d+)\s+(\S+)\s+(\S+)\s+(\S+)\s+\S+\s+\S+\s*$", told, re.MULTILINE)
				columns[vector] = {"magnitude": [float(row[2]) for row in rows], "phase": [float(row[3]) for row in rows]}
			references[key] = {"analysis": "fourier", "frequency": spice_number(fourier.group(1)), "stop": spice_number(transient.group(2)), "max_step": spice_number(transient.group(4)), "values": columns, "netlist": netlist}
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
		"build": "ngspice-47 (git tag ngspice-47, commit a80f6e3e95d51534905b1f23410a951802666656), built from source with XSPICE, CIDER and OSDI disabled. One local build fix: without XSPICE, src/include/ngspice/optdefs.h lacks OPT_ENH_RSHUNT, which cktsopt.c names only to print a warning for the rshunt option; it is declared for the build. It does not touch any analysis. The netlists of SKY130's transistors ran in the same version built with XSPICE, which they have no part of.",
		"kit": "SkyWater's open process design kit SKY130, its models for ngspice: github.com/fossi-foundation/skywater-pdk-libs-sky130_fd_pr, commit 29b55153fd9f4badef05a02667184b81789d1f61, combined_models/continuous (Copyright 2020 The SkyWater PDK Authors, Apache License 2.0). Its unit of length is 1 um.",
		"constants": "ngspice-47 uses CODATA 2014 values (k = 1.38064852e-23 J/K, q = 1.6021766208e-19 C, src/include/ngspice/const.h). Its thermal voltage differs from the exact SI value by 3.4e-7 relative, far below every tolerance here.",
		"resampling": "Transient vectors are resampled linearly onto " + str(grid_points) + " equal steps from 0 to TSTOP. TMAX is at most TSTOP / 1000.",
		"sweeps": "DC sweeps are kept point for point, as ngspice wrote them with numdgt 12, with tolerances of RELTOL 1e-9, VNTOL 1e-12 V and ABSTOL 1e-15 A, so its points are converged far beyond the comparison: at SPICE's default RELTOL, ngspice's .dc points can sit 3e-4 of their value from the exact answer. Frequency responses start from an operating point with the same tolerances.",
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
	lines.append("\tstatic data = " + json.dumps(dict(sorted(references.items())) if names else references, ensure_ascii=False, separators=(", ", ": ")) + ';')
	lines.append('}')
	with open(target, 'w') as file:
		file.write("\n".join(lines) + "\n")
	print("wrote", os.path.normpath(target), "with", ", ".join(sorted(references)))


main()
