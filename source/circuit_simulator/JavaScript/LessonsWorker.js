/*
	circuit_simulator: checks a step of a guided lab beside the page (roadmap step 9.5; LessonsHost.js starts it), so that a circuit that takes long to simulate holds up nothing.

	It is first told which files to load: those of the page itself, in its order, up to Lessons.js, all without the DOM. Then each message is a step to check, { lesson, step, project, typed }, and is answered with what Lessons.check says of it.
*/
self.onmessage = ({ data }) => {
	if (data.files) {
		importScripts(...data.files);
		postMessage({ ready: true });
		return;
	}
	const { lesson, step, project, typed } = data;
	postMessage(Lessons.check(lesson, step, project, typed));
};
