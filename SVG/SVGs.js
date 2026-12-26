/*
	The shared SVG library: the list of every drawing that the tools use.
	Each drawing is one file in this folder, named after its key in the list: server is server.svg.
	See, search and add them in the SVGs tool (source/SVGs/index.html). The rules are in AGENTS.md, under "SVGs".

	USING ONE
	A page needs only the file, not this script:
		<svg class="glyph" aria-hidden="true"><use href="../../SVG/server.svg#svg"></use></svg>
	It takes the color of the text around it, and its size from the page's CSS.
	Load this script only where a page needs the list itself, or a drawing's data, as infinite_canvas does for its boards.

	ADDING ONE
	The SVGs tool prepares both parts, from any .svg file:
	1. name.svg in this folder. Its root has id="svg" (the #svg above points at it), a viewBox and no width or height,
	and fill="currentColor" when the drawing has one color. A comment in the file says where it comes from.
	2. Its line in the list below, next to the others of its group.
	Icons come from Material Symbols, Rounded style, filled, by Google (Apache License 2.0), so that all have the same weight:
	https://github.com/google/material-design-icons, symbols/web/<name>/materialsymbolsrounded/<name>_fill1_24px.svg
	Skip one whose viewBox is not "0 -960 960 960": a few still use the old 24 px grid and would draw tiny on a board.

	THE FIELDS
	label: its name for people. A new name or label must not match that of another drawing: infinite_canvas finds a drawing by either.
	group: the heading it stands under. Interface is for what only the tools themselves need. Every other group is also offered
	as an icon on infinite_canvas boards, so a drawing there is one path on Material's grid.
	words: other words that a search finds it by. Optional.
	material: its name in Material Symbols, when it comes from there.
	file: where the file is, when it is not in this folder.
	image: true when pages show it with <img src="../../SVG/server.svg" alt=""> instead of <use>. A drawing with a gradient, a clip path
	or a mask needs it: Safari does not draw those through <use>. It has its own colors then.

	Never rename or delete one: pages and saved boards ask for it by name.
*/
class SVGs {
	/////////////////////////// Static

	/////////// Variables

	static list = {
		// Infrastructure
		server: { label: "Server", group: "Infrastructure", material: "dns" },
		database: { label: "Database", group: "Infrastructure", material: "database" },
		bucket: { label: "Storage", group: "Infrastructure", material: "inventory_2" },
		disk: { label: "Disk", group: "Infrastructure", material: "hard_drive" },
		cache: { label: "Cache", group: "Infrastructure", material: "bolt" },
		queue: { label: "Queue", group: "Infrastructure", words: "broker message topic", material: "view_week" },
		cloud: { label: "Cloud", group: "Infrastructure", material: "cloud" },
		container: { label: "Container", group: "Infrastructure", material: "deployed_code" },
		layers: { label: "Layers", group: "Infrastructure", material: "stacks" },
		balancer: { label: "Load balancer", group: "Infrastructure", words: "proxy", material: "call_split" },
		network: { label: "Network", group: "Infrastructure", material: "lan" },
		router: { label: "Router", group: "Infrastructure", material: "router" },
		wifi: { label: "Wi-Fi", group: "Infrastructure", words: "wireless wlan", material: "wifi" },
		hub: { label: "Hub", group: "Infrastructure", material: "hub" },
		rack: { label: "Rack", group: "Infrastructure", words: "server cluster datacenter hardware", material: "storage" },
		host: { label: "Host", group: "Infrastructure", words: "vm virtual machine instance node", material: "host" },
		cloud_sync: { label: "Cloud sync", group: "Infrastructure", words: "replication replicate mirror", material: "cloud_sync" },
		private_cloud: { label: "Private cloud", group: "Infrastructure", words: "vpc private network secure isolated", material: "cloud_lock" },
		warehouse: { label: "Warehouse", group: "Infrastructure", words: "data dwh analytics olap", material: "warehouse" },
		cell_tower: { label: "Cell tower", group: "Infrastructure", words: "mobile network antenna radio lte 5g", material: "cell_tower" },
		satellite: { label: "Satellite", group: "Infrastructure", words: "space orbit gps", material: "satellite_alt" },
		fan_out: { label: "Fan-out", group: "Infrastructure", words: "fanout broadcast distribute pubsub publish subscribe", material: "device_hub" },
		stream: { label: "Stream", group: "Infrastructure", words: "events streaming realtime topic", material: "stream" },
		data_lake: { label: "Data lake", group: "Infrastructure", words: "lake water waves raw", material: "water" },
		search_index: { label: "Search index", group: "Infrastructure", words: "index lookup query fulltext", material: "database_search" },
		migration: { label: "Migration", group: "Infrastructure", words: "migrate import ingest load etl", material: "database_upload" },
		backup: { label: "Backup", group: "Infrastructure", words: "snapshot restore dump copy", material: "backup_table" },
		// Code
		api: { label: "API", group: "Code", material: "data_object" },
		lambda: { label: "Function", group: "Code", material: "function" },
		gear: { label: "Service", group: "Code", words: "settings config configuration preferences cog", material: "settings" },
		cpu: { label: "CPU", group: "Code", words: "processor chip", material: "memory" },
		code: { label: "Code", group: "Code", words: "source", material: "code" },
		terminal: { label: "Terminal", group: "Code", material: "terminal" },
		git: { label: "Branch", group: "Code", material: "fork_right" },
		merge: { label: "Merge", group: "Code", material: "merge" },
		commit: { label: "Commit", group: "Code", material: "commit" },
		tag: { label: "Tag", group: "Code", words: "label release version", material: "sell" },
		webhook: { label: "Webhook", group: "Code", material: "webhook" },
		schema: { label: "Schema", group: "Code", material: "schema" },
		table: { label: "Table", group: "Code", material: "table" },
		bug: { label: "Bug", group: "Code", material: "bug_report" },
		logs: { label: "Logs", group: "Code", words: "log journal", material: "receipt_long" },
		build: { label: "Build", group: "Code", words: "wrench compile ci", material: "build" },
		test: { label: "Test", group: "Code", words: "experiment qa lab", material: "science" },
		package: { label: "Package", group: "Code", words: "artifact box bundle module library dependency", material: "package_2" },
		plugin: { label: "Plugin", group: "Code", words: "extension addon module integration", material: "extension" },
		model: { label: "AI model", group: "Code", words: "brain ml llm neural", material: "neurology" },
		array: { label: "Array", group: "Code", words: "list brackets collection", material: "data_array" },
		sql: { label: "SQL", group: "Code", words: "query database relational", material: "sql" },
		json: { label: "JSON", group: "Code", words: "object config data format", material: "file_json" },
		javascript: { label: "JavaScript", group: "Code", words: "js script frontend", material: "javascript" },
		html: { label: "HTML", group: "Code", words: "markup web page", material: "html" },
		css: { label: "CSS", group: "Code", words: "style stylesheet styles", material: "css" },
		diff: { label: "Diff", group: "Code", words: "compare changes patch difference", material: "difference" },
		regex: { label: "Regex", group: "Code", words: "regular expression pattern match", material: "regular_expression" },
		markdown: { label: "Markdown", group: "Code", words: "md readme docs", material: "markdown" },
		gateway: { label: "API gateway", group: "Code", words: "gateway ingress proxy routing edge", material: "api" },
		http: { label: "HTTP", group: "Code", words: "request rest protocol web", material: "http" },
		graph: { label: "Graph", group: "Code", words: "nodes edges network relationships", material: "graph_3" },
		cluster: { label: "Cluster", group: "Code", words: "ring nodes peers replicas", material: "graph_6" },
		repository: { label: "Repository", group: "Code", words: "repo git source project codebase", material: "folder_code" },
		tree: { label: "Tree", group: "Code", words: "hierarchy org chart workflow pipeline structure", material: "account_tree" },
		dataset: { label: "Dataset", group: "Code", words: "data collection records", material: "dataset" },
		// Clients
		user: { label: "User", group: "Clients", words: "person profile human customer", material: "person" },
		users: { label: "Users", group: "Clients", words: "people group", material: "group" },
		building: { label: "Organization", group: "Clients", words: "company business tenant office", material: "domain" },
		browser: { label: "Browser", group: "Clients", material: "web" },
		mobile: { label: "Mobile", group: "Clients", material: "smartphone" },
		tablet: { label: "Tablet", group: "Clients", words: "ipad", material: "tablet_mac" },
		desktop: { label: "Desktop", group: "Clients", material: "desktop_windows" },
		globe: { label: "Internet", group: "Clients", material: "language" },
		bot: { label: "AI agent", group: "Clients", material: "smart_toy" },
		laptop: { label: "Laptop", group: "Clients", words: "notebook computer", material: "laptop_mac" },
		watch: { label: "Watch", group: "Clients", words: "smartwatch wearable wrist", material: "watch" },
		tv: { label: "TV", group: "Clients", words: "television screen display", material: "tv" },
		game_console: { label: "Game console", group: "Clients", words: "game gaming gamepad controller console", material: "sports_esports" },
		devices: { label: "Devices", group: "Clients", words: "multi device responsive cross platform", material: "devices" },
		sensor: { label: "Sensor", group: "Clients", words: "iot signal beacon telemetry", material: "sensors" },
		// People
		support_agent: { label: "Support agent", group: "People", words: "helpdesk customer service headset operator", material: "support_agent" },
		engineer: { label: "Engineer", group: "People", words: "developer worker builder", material: "engineering" },
		account: { label: "Account", group: "People", words: "profile avatar user", material: "account_circle" },
		team: { label: "Team", group: "People", words: "people group crowd community squad", material: "groups" },
		sign_up: { label: "Sign up", group: "People", words: "register invite new user signup", material: "person_add" },
		employee: { label: "Employee", group: "People", words: "staff badge worker", material: "badge" },
		user_settings: { label: "User settings", group: "People", words: "account settings profile preferences", material: "manage_accounts" },
		accessibility: { label: "Accessibility", group: "People", words: "a11y disability inclusive", material: "accessibility" },
		thinking: { label: "Thinking", group: "People", words: "mind brain psychology thought", material: "psychology" },
		guest: { label: "Guest", group: "People", words: "visitor wave hello", material: "emoji_people" },
		anonymous: { label: "Anonymous", group: "People", words: "no account logged out unknown", material: "no_accounts" },
		// Hardware
		printer: { label: "Printer", group: "Hardware", words: "print paper", material: "print" },
		keyboard: { label: "Keyboard", group: "Hardware", words: "typing keys input", material: "keyboard" },
		mouse: { label: "Mouse", group: "Hardware", words: "pointer click", material: "mouse" },
		headphones: { label: "Headphones", group: "Hardware", words: "headset listen audio", material: "headphones" },
		camera: { label: "Camera", group: "Hardware", words: "photo picture snapshot", material: "photo_camera" },
		speaker: { label: "Speaker", group: "Hardware", words: "sound loudspeaker", material: "speaker" },
		usb: { label: "USB", group: "Hardware", words: "port connector", material: "usb" },
		bluetooth: { label: "Bluetooth", group: "Hardware", words: "wireless pairing ble", material: "bluetooth" },
		battery: { label: "Battery", group: "Hardware", words: "charge energy power", material: "battery_full" },
		ram: { label: "RAM", group: "Hardware", words: "memory dimm", material: "memory_alt" },
		temperature: { label: "Temperature", group: "Hardware", words: "thermostat heat thermometer", material: "thermostat" },
		circuit_board: { label: "Circuit board", group: "Hardware", words: "microcontroller embedded pcb chip", material: "developer_board" },
		plug: { label: "Plug", group: "Hardware", words: "power electricity outlet socket supply", material: "power" },
		cable: { label: "Cable", group: "Hardware", words: "wire cord connection", material: "cable" },
		// Security
		lock: { label: "Auth", group: "Security", words: "login authentication secure", material: "lock" },
		unlock: { label: "Unlocked", group: "Security", words: "open public", material: "lock_open" },
		key: { label: "Key", group: "Security", material: "key" },
		shield: { label: "Firewall", group: "Security", words: "security protection waf", material: "shield" },
		encrypted: { label: "Encryption", group: "Security", material: "encrypted" },
		token: { label: "Token", group: "Security", material: "token" },
		cookie: { label: "Cookie", group: "Security", material: "cookie" },
		admin: { label: "Admin", group: "Security", words: "administrator role permission superuser", material: "admin_panel_settings" },
		verified: { label: "Verified", group: "Security", words: "certificate cert tls trusted badge", material: "verified" },
		biometrics: { label: "Biometrics", group: "Security", words: "fingerprint touch scan", material: "fingerprint" },
		face_id: { label: "Face ID", group: "Security", words: "face recognition biometric", material: "face" },
		password: { label: "Password", group: "Security", words: "credentials secret passphrase", material: "password" },
		passkey: { label: "Passkey", group: "Security", words: "webauthn fido passwordless", material: "passkey" },
		vpn: { label: "VPN", group: "Security", words: "tunnel private network", material: "vpn_lock" },
		audit: { label: "Audit", group: "Security", words: "policy compliance inspection scan", material: "policy" },
		protected: { label: "Protected", group: "Security", words: "secure safe trusted", material: "verified_user" },
		threat: { label: "Threat", group: "Security", words: "attack vulnerability breach malware unsafe", material: "gpp_bad" },
		risk: { label: "Risk", group: "Security", words: "warning exposure vulnerable", material: "gpp_maybe" },
		reset_password: { label: "Reset password", group: "Security", words: "recover forgot reset", material: "lock_reset" },
		two_factor: { label: "Two-factor", group: "Security", words: "2fa mfa otp authenticator", material: "phonelink_lock" },
		pin_code: { label: "PIN code", group: "Security", words: "pin otp digits passcode", material: "pin" },
		compliance: { label: "Compliance", group: "Security", words: "legal law regulation gdpr court", material: "gavel" },
		privacy: { label: "Privacy", group: "Security", words: "personal data gdpr", material: "privacy_tip" },
		identity: { label: "Identity", group: "Security", words: "id card identification kyc", material: "id_card" },
		expiry: { label: "Expiry", group: "Security", words: "timeout ttl session expire", material: "lock_clock" },
		access_control: { label: "Access control", group: "Security", words: "rbac permission role access", material: "lock_person" },
		security_key: { label: "Security key", group: "Security", words: "hardware token fido", material: "security_key" },
		// Operations
		metrics: { label: "Metrics", group: "Operations", words: "graph chart stats", material: "monitoring" },
		dashboard: { label: "Dashboard", group: "Operations", words: "panel overview", material: "dashboard" },
		speed: { label: "Performance", group: "Operations", words: "fast gauge", material: "speed" },
		sync: { label: "Sync", group: "Operations", material: "sync" },
		deploy: { label: "Deploy", group: "Operations", words: "release launch ship rocket", material: "rocket_launch" },
		history: { label: "History", group: "Operations", words: "audit rollback restore revisions", material: "history" },
		clock: { label: "Cron", group: "Operations", words: "time schedule job", material: "schedule" },
		calendar: { label: "Calendar", group: "Operations", words: "date event day", material: "calendar_month" },
		timer: { label: "Timer", group: "Operations", words: "stopwatch timeout", material: "timer" },
		upload: { label: "Upload", group: "Operations", material: "cloud_upload" },
		download: { label: "Download", group: "Operations", material: "cloud_download" },
		search: { label: "Search", group: "Operations", words: "find magnifier lookup", material: "search" },
		health_check: { label: "Health check", group: "Operations", words: "heartbeat liveness uptime probe monitor", material: "monitor_heart" },
		troubleshoot: { label: "Troubleshoot", group: "Operations", words: "debug diagnose investigate", material: "troubleshoot" },
		support: { label: "Support", group: "Operations", words: "help lifebuoy helpdesk", material: "support" },
		incident: { label: "Incident", group: "Operations", words: "outage emergency alert page oncall", material: "crisis_alert" },
		maintenance: { label: "Maintenance", group: "Operations", words: "tools repair fix construction", material: "construction" },
		update: { label: "Update", group: "Operations", words: "upgrade version patch", material: "update" },
		restore: { label: "Restore", group: "Operations", words: "rollback recover revert", material: "settings_backup_restore" },
		alarm: { label: "Alarm", group: "Operations", words: "alert reminder wake clock", material: "alarm" },
		automation: { label: "Automation", group: "Operations", words: "robot arm automate assembly", material: "precision_manufacturing" },
		latency: { label: "Latency", group: "Operations", words: "ping network speed connectivity", material: "network_check" },
		// Planning
		checklist: { label: "Checklist", group: "Planning", words: "todo list tasks steps", material: "checklist" },
		task: { label: "Task", group: "Planning", words: "todo done job", material: "task" },
		ticket: { label: "Ticket", group: "Planning", words: "issue request support", material: "confirmation_number" },
		kanban: { label: "Kanban", group: "Planning", words: "board columns cards agile", material: "view_kanban" },
		roadmap: { label: "Roadmap", group: "Planning", words: "gantt timeline plan schedule", material: "view_timeline" },
		sprint: { label: "Sprint", group: "Planning", words: "agile iteration fast", material: "sprint" },
		backlog: { label: "Backlog", group: "Planning", words: "pending todo queue waiting", material: "pending_actions" },
		requirements: { label: "Requirements", group: "Planning", words: "spec brief clipboard document", material: "assignment" },
		review: { label: "Review", group: "Planning", words: "verify qa inspect approve", material: "fact_check" },
		approval: { label: "Approval", group: "Planning", words: "approve sign off stamp accept", material: "approval" },
		achievement: { label: "Achievement", group: "Planning", words: "trophy win award reward goal", material: "trophy" },
		event: { label: "Event", group: "Planning", words: "meeting appointment date", material: "event" },
		steps: { label: "Steps", group: "Planning", words: "numbered ordered sequence list", material: "format_list_numbered" },
		checked: { label: "Checked", group: "Planning", words: "checkbox done tick", material: "check_box" },
		unchecked: { label: "Unchecked", group: "Planning", words: "checkbox todo empty open", material: "check_box_outline_blank" },
		// Charts
		bar_chart: { label: "Bar chart", group: "Charts", words: "bars histogram graph", material: "bar_chart" },
		pie_chart: { label: "Pie chart", group: "Charts", words: "share proportion graph", material: "pie_chart" },
		line_chart: { label: "Line chart", group: "Charts", words: "line graph trend", material: "show_chart" },
		area_chart: { label: "Area chart", group: "Charts", words: "area graph", material: "area_chart" },
		scatter_plot: { label: "Scatter plot", group: "Charts", words: "points correlation", material: "scatter_plot" },
		usage: { label: "Usage", group: "Charts", words: "quota capacity consumption donut", material: "data_usage" },
		growth: { label: "Growth", group: "Charts", words: "trending increase rise up", material: "trending_up" },
		decline: { label: "Decline", group: "Charts", words: "trending decrease drop fall down", material: "trending_down" },
		analytics: { label: "Analytics", group: "Charts", words: "report stats statistics", material: "analytics" },
		leaderboard: { label: "Leaderboard", group: "Charts", words: "ranking podium top", material: "leaderboard" },
		percent: { label: "Percent", group: "Charts", words: "percentage ratio rate", material: "percent" },
		// Files
		file: { label: "File", group: "Files", words: "document doc page", material: "description" },
		image: { label: "Image", group: "Files", words: "photo picture media", material: "image" },
		video: { label: "Video", group: "Files", words: "movie camera stream media", material: "videocam" },
		audio: { label: "Audio", group: "Files", words: "mic microphone voice sound speech media", material: "mic" },
		folder: { label: "Folder", group: "Files", words: "directory", material: "folder" },
		article: { label: "Article", group: "Files", words: "document page text post doc", material: "article" },
		sticky_note: { label: "Sticky note", group: "Files", words: "note postit memo reminder", material: "sticky_note_2" },
		pdf: { label: "PDF", group: "Files", words: "document print", material: "picture_as_pdf" },
		attachment: { label: "Attachment", group: "Files", words: "paperclip clip attach", material: "attach_file" },
		open_folder: { label: "Open folder", group: "Files", words: "directory browse", material: "folder_open" },
		zip: { label: "Zip", group: "Files", words: "archive compressed compress", material: "folder_zip" },
		archive: { label: "Archive", group: "Files", words: "box store cold", material: "archive" },
		docs: { label: "Docs", group: "Files", words: "documentation manual guide book read", material: "menu_book" },
		presentation: { label: "Presentation", group: "Files", words: "slides deck slideshow", material: "slideshow" },
		contract: { label: "Contract", group: "Files", words: "agreement terms legal", material: "contract" },
		shared_folder: { label: "Shared folder", group: "Files", words: "shared drive team", material: "folder_shared" },
		new_file: { label: "New file", group: "Files", words: "create add document", material: "note_add" },
		csv: { label: "CSV", group: "Files", words: "spreadsheet comma data export", material: "csv" },
		music: { label: "Music", group: "Files", words: "song audio sound note", material: "music_note" },
		// Communication
		bell: { label: "Notification", group: "Communication", material: "notifications" },
		mail: { label: "Email", group: "Communication", words: "envelope message", material: "mail" },
		chat: { label: "Chat", group: "Communication", words: "message conversation", material: "chat" },
		phone: { label: "Phone", group: "Communication", words: "call voice telephone", material: "call" },
		send: { label: "Send", group: "Communication", material: "send" },
		forum: { label: "Forum", group: "Communication", words: "discussion thread conversation community", material: "forum" },
		announcement: { label: "Announcement", group: "Communication", words: "megaphone marketing campaign promote broadcast", material: "campaign" },
		sms: { label: "SMS", group: "Communication", words: "text message mobile", material: "sms" },
		inbox: { label: "Inbox", group: "Communication", words: "incoming received messages", material: "inbox" },
		outbox: { label: "Outbox", group: "Communication", words: "outgoing sent", material: "outbox" },
		contacts: { label: "Contacts", group: "Communication", words: "address book directory people", material: "contacts" },
		mention: { label: "Mention", group: "Communication", words: "at email address handle", material: "alternate_email" },
		feed: { label: "Feed", group: "Communication", words: "rss subscribe updates", material: "rss_feed" },
		broadcast: { label: "Broadcast", group: "Communication", words: "podcast live radio", material: "podcasts" },
		video_call: { label: "Video call", group: "Communication", words: "meeting conference camera", material: "video_call" },
		translate: { label: "Translate", group: "Communication", words: "language i18n localization l10n", material: "translate" },
		news: { label: "News", group: "Communication", words: "newsletter press blog", material: "newspaper" },
		alert: { label: "Alert", group: "Communication", words: "ringing urgent page", material: "notifications_active" },
		// Commerce
		payments: { label: "Payments", group: "Commerce", words: "money cash billing", material: "payments" },
		cart: { label: "Cart", group: "Commerce", words: "shopping checkout order basket", material: "shopping_cart" },
		store: { label: "Store", group: "Commerce", words: "shop retail branch", material: "store" },
		receipt: { label: "Receipt", group: "Commerce", words: "bill purchase proof", material: "receipt" },
		card: { label: "Card", group: "Commerce", words: "credit debit payment", material: "credit_card" },
		wallet: { label: "Wallet", group: "Commerce", words: "balance funds money", material: "account_balance_wallet" },
		bank: { label: "Bank", group: "Commerce", words: "finance institution", material: "account_balance" },
		shipping: { label: "Shipping", group: "Commerce", words: "delivery truck logistics courier", material: "local_shipping" },
		invoice: { label: "Invoice", group: "Commerce", words: "bill quote estimate", material: "request_quote" },
		money: { label: "Money", group: "Commerce", words: "dollar price cost currency cash", material: "attach_money" },
		refund: { label: "Refund", group: "Commerce", words: "money back exchange currency", material: "currency_exchange" },
		point_of_sale: { label: "Point of sale", group: "Commerce", words: "pos cash register checkout till", material: "point_of_sale" },
		qr_code: { label: "QR code", group: "Commerce", words: "scan code", material: "qr_code" },
		order: { label: "Order", group: "Commerce", words: "bag purchase shopping", material: "shopping_bag" },
		gift: { label: "Gift", group: "Commerce", words: "present reward voucher bonus", material: "redeem" },
		discount: { label: "Discount", group: "Commerce", words: "sale promo coupon deal", material: "percent_discount" },
		product_return: { label: "Return", group: "Commerce", words: "returns send back refund", material: "assignment_return" },
		subscription: { label: "Subscription", group: "Commerce", words: "recurring plan membership", material: "subscriptions" },
		deal: { label: "Deal", group: "Commerce", words: "handshake partnership agreement", material: "handshake" },
		// Places
		home: { label: "Home", group: "Places", words: "house start main landing", material: "home" },
		location: { label: "Location", group: "Places", words: "pin place marker address gps geo", material: "location_on" },
		map: { label: "Map", group: "Places", words: "geography region", material: "map" },
		compass: { label: "Compass", group: "Places", words: "explore discover navigation direction", material: "explore" },
		city: { label: "City", group: "Places", words: "town urban buildings apartment", material: "apartment" },
		school: { label: "School", group: "Places", words: "education university learning", material: "school" },
		hospital: { label: "Hospital", group: "Places", words: "health medical clinic", material: "local_hospital" },
		factory: { label: "Factory", group: "Places", words: "plant manufacturing industry production", material: "factory" },
		flight: { label: "Flight", group: "Places", words: "plane airplane travel airport", material: "flight" },
		train: { label: "Train", group: "Places", words: "rail railway metro transit", material: "train" },
		car: { label: "Car", group: "Places", words: "vehicle automobile drive", material: "directions_car" },
		signpost: { label: "Signpost", group: "Places", words: "direction sign way choice crossroads", material: "signpost" },
		// Actions
		add: { label: "Add", group: "Actions", words: "plus create new insert", material: "add" },
		view: { label: "View", group: "Actions", words: "read eye see show", material: "visibility" },
		edit: { label: "Edit", group: "Actions", words: "update change modify pencil write", material: "edit" },
		trash: { label: "Delete", group: "Actions", words: "bin garbage", material: "delete" },
		close: { label: "Remove", group: "Actions", words: "x cross no", material: "close" },
		link: { label: "Link", group: "Actions", words: "url chain href", material: "link" },
		filter: { label: "Filter", group: "Actions", words: "funnel", material: "filter_alt" },
		retry: { label: "Retry", group: "Actions", words: "refresh reload again repeat", material: "refresh" },
		play: { label: "Run", group: "Actions", words: "start execute begin", material: "play_arrow" },
		pause: { label: "Pause", group: "Actions", words: "hold suspend", material: "pause" },
		stop: { label: "Stop", group: "Actions", words: "halt end terminate kill", material: "stop" },
		save: { label: "Save", group: "Actions", words: "floppy disk store keep", material: "save" },
		copy: { label: "Copy", group: "Actions", words: "duplicate clone", material: "content_copy" },
		paste: { label: "Paste", group: "Actions", words: "clipboard", material: "content_paste" },
		cut: { label: "Cut", group: "Actions", words: "scissors", material: "content_cut" },
		share: { label: "Share", group: "Actions", words: "social", material: "share" },
		open_link: { label: "Open link", group: "Actions", words: "external new tab window outside", material: "open_in_new" },
		login: { label: "Log in", group: "Actions", words: "signin sign enter", material: "login" },
		logout: { label: "Log out", group: "Actions", words: "signout exit leave", material: "logout" },
		configure: { label: "Configure", group: "Actions", words: "settings tune adjust options sliders", material: "tune" },
		sort: { label: "Sort", group: "Actions", words: "order arrange", material: "sort" },
		undo: { label: "Undo", group: "Actions", words: "back revert", material: "undo" },
		redo: { label: "Redo", group: "Actions", words: "forward repeat", material: "redo" },
		bookmark: { label: "Bookmark", group: "Actions", words: "later mark", material: "bookmark" },
		pushpin: { label: "Pin", group: "Actions", words: "pushpin stick keep", material: "keep" },
		publish: { label: "Publish", group: "Actions", words: "release push", material: "publish" },
		menu: { label: "Menu", group: "Actions", words: "hamburger navigation", material: "menu" },
		more: { label: "More", group: "Actions", words: "ellipsis options dots", material: "more_horiz" },
		import: { label: "Import", group: "Actions", words: "input in load", material: "input" },
		export: { label: "Export", group: "Actions", words: "output out", material: "output" },
		restart: { label: "Restart", group: "Actions", words: "reboot reset reload", material: "restart_alt" },
		power: { label: "Power", group: "Actions", words: "on off shutdown boot", material: "power_settings_new" },
		hide: { label: "Hide", group: "Actions", words: "hidden invisible private", material: "visibility_off" },
		// Arrows
		arrow_right: { label: "Arrow right", group: "Arrows", words: "next forward east", material: "arrow_forward" },
		arrow_left: { label: "Arrow left", group: "Arrows", words: "back previous west", material: "arrow_back" },
		arrow_up: { label: "Arrow up", group: "Arrows", words: "north increase", material: "arrow_upward" },
		arrow_down: { label: "Arrow down", group: "Arrows", words: "south decrease", material: "arrow_downward" },
		arrow_up_right: { label: "Arrow up right", group: "Arrows", words: "diagonal outward external northeast", material: "call_made" },
		swap: { label: "Swap", group: "Arrows", words: "exchange switch trade", material: "swap_horiz" },
		two_way: { label: "Two-way", group: "Arrows", words: "bidirectional duplex both", material: "sync_alt" },
		compare: { label: "Compare", group: "Arrows", words: "versus converge", material: "compare_arrows" },
		alternative: { label: "Alternative", group: "Arrows", words: "route option detour fork choice", material: "alt_route" },
		route: { label: "Route", group: "Arrows", words: "path journey trip way", material: "route" },
		shuffle: { label: "Shuffle", group: "Arrows", words: "random mix", material: "shuffle" },
		loop: { label: "Loop", group: "Arrows", words: "repeat iterate again cycle", material: "repeat" },
		cycle: { label: "Cycle", group: "Arrows", words: "lifecycle circular rotation", material: "cycle" },
		u_turn: { label: "U-turn", group: "Arrows", words: "return reverse rollback", material: "u_turn_left" },
		split: { label: "Split", group: "Arrows", words: "fork divide branch", material: "arrow_split" },
		move: { label: "Move", group: "Arrows", words: "drag pan four way", material: "open_with" },
		aggregate: { label: "Aggregate", group: "Arrows", words: "gather collect combine inward", material: "arrows_input" },
		// Status
		check: { label: "Check", group: "Status", material: "check_circle" },
		done: { label: "Done", group: "Status", words: "check tick yes ok complete", material: "check" },
		cancel: { label: "Failed", group: "Status", words: "x cross reject no", material: "cancel" },
		warning: { label: "Warning", group: "Status", material: "warning" },
		error: { label: "Error", group: "Status", words: "alert exclamation problem", material: "error" },
		info: { label: "Info", group: "Status", words: "information about details note", material: "info" },
		question: { label: "Question", group: "Status", words: "help unknown ask", material: "help" },
		block: { label: "Blocked", group: "Status", words: "deny forbidden ban", material: "block" },
		pending: { label: "Pending", group: "Status", words: "wait hourglass loading queued", material: "hourglass" },
		offline: { label: "Offline", group: "Status", words: "down outage disconnected", material: "cloud_off" },
		star: { label: "Star", group: "Status", words: "favorite important priority", material: "star" },
		flag: { label: "Flag", group: "Status", words: "milestone goal mark", material: "flag" },
		idea: { label: "Idea", group: "Status", words: "lightbulb bulb insight tip", material: "lightbulb" },
		priority: { label: "Priority", group: "Status", words: "important urgent high exclamation", material: "priority_high" },
		critical: { label: "Critical", group: "Status", words: "severe stop report violation", material: "report" },
		disabled: { label: "Disabled", group: "Status", words: "off inactive minus", material: "do_not_disturb_on" },
		like: { label: "Like", group: "Status", words: "thumbs up approve good yes upvote", material: "thumb_up" },
		dislike: { label: "Dislike", group: "Status", words: "thumbs down reject bad downvote", material: "thumb_down" },
		heart: { label: "Heart", group: "Status", words: "love favorite health", material: "favorite" },
		happy: { label: "Happy", group: "Status", words: "smile satisfied positive mood emotion", material: "sentiment_satisfied" },
		neutral: { label: "Neutral", group: "Status", words: "meh okay mood emotion", material: "sentiment_neutral" },
		unhappy: { label: "Unhappy", group: "Status", words: "sad frown negative mood emotion", material: "sentiment_dissatisfied" },
		new: { label: "New", group: "Status", words: "fresh latest badge", material: "fiber_new" },
		hot: { label: "Hot", group: "Status", words: "fire trending popular burning", material: "local_fire_department" },
		required: { label: "Required", group: "Status", words: "asterisk mandatory", material: "emergency" },
		in_progress: { label: "In progress", group: "Status", words: "loading working spinner busy", material: "progress_activity" },
		sync_error: { label: "Sync error", group: "Status", words: "conflict sync failed", material: "sync_problem" },
		dot: { label: "Dot", group: "Status", words: "circle point bullet marker", material: "brightness_1" },
		// Interface
		chevron_up: { label: "Chevron up", group: "Interface", words: "previous collapse fold", material: "keyboard_arrow_up" },
		chevron_down: { label: "Chevron down", group: "Interface", words: "next expand unfold dropdown", material: "keyboard_arrow_down" },
		chevron_left: { label: "Chevron left", group: "Interface", words: "previous back collapse", material: "chevron_backward" },
		chevron_right: { label: "Chevron right", group: "Interface", words: "next forward open", material: "chevron_forward" },
		swap_vertical: { label: "Swap vertical", group: "Interface", words: "sort order reverse up down", material: "swap_vert" },
		minus: { label: "Minus", group: "Interface", words: "subtract less zoom out", material: "remove" },
		step: { label: "Step", group: "Interface", words: "advance next single debug", material: "step" },
		cursor: { label: "Cursor", group: "Interface", words: "select pointer arrow", material: "arrow_selector_tool" },
		hand: { label: "Hand", group: "Interface", words: "pan drag grab", material: "pan_tool" },
		draw: { label: "Draw", group: "Interface", words: "sketch freehand pencil ink", material: "draw" },
		pen: { label: "Pen", group: "Interface", words: "stylus brush nib write", material: "stylus_pen" },
		fountain_pen: { label: "Fountain pen", group: "Interface", words: "stylus brush nib ink write", material: "stylus_fountain_pen" },
		highlighter: { label: "Highlighter", group: "Interface", words: "stylus brush marker", material: "stylus_highlighter" },
		eraser: { label: "Eraser", group: "Interface", words: "erase rubber", material: "ink_eraser" },
		eyedropper: { label: "Eyedropper", group: "Interface", words: "color colour picker pipette", material: "colorize" },
		text: { label: "Text", group: "Interface", words: "type letter heading note", material: "title" },
		match_case: { label: "Letter case", group: "Interface", words: "text uppercase lowercase letters typography", material: "match_case" },
		shapes: { label: "Shapes", group: "Interface", words: "icons drawings svg library", material: "category" },
		flowchart: { label: "Flowchart", group: "Interface", words: "flow diagram process", material: "flowchart" },
		connector: { label: "Connector", group: "Interface", words: "path line link join", material: "conversion_path" },
		toolbar: { label: "Toolbar", group: "Interface", words: "surface window frame panel header", material: "toolbar" },
		dot_grid: { label: "Dot grid", group: "Interface", words: "breadboard holes dots", material: "apps" },
		rows: { label: "Rows", group: "Interface", words: "table lines list", material: "table_rows" },
		columns: { label: "Columns", group: "Interface", words: "two split side panes both", material: "view_column_2" },
		resize_image: { label: "Resize image", group: "Interface", words: "scale size picture", material: "photo_size_select_large" },
		flow_terminal: { label: "Flow start or end", group: "Interface", words: "pill oval begin stop" },
		flow_process: { label: "Flow process", group: "Interface", words: "rectangle step action" },
		flow_decision: { label: "Flow decision", group: "Interface", words: "diamond branch question condition" },
		flow_io: { label: "Flow input or output", group: "Interface", words: "parallelogram request response" },
		flow_data: { label: "Flow data", group: "Interface", words: "cylinder store record" },
		drop_zone: { label: "Drop zone", group: "Interface", words: "upload file plus square" },
		logo: { label: "web_tools logo", group: "Interface", words: "favicon rocket brand", file: "../images/Favicon/logo.svg", image: true }
	};

	// The folder this script is in, so that every page finds the files from wherever it is.
	static #folder = new URL('.', document.currentScript.src);
	static #files = new Map();


	/////////// APIs

	static url(name) {
		return new URL(this.list[name].file || `${name}.svg`, this.#folder).href;
	}

	// The text of a drawing's file. It is fetched once; after a failure, the next call tries again.
	static load(name) {
		let file = this.#files.get(name);
		if (!file) {
			file = this.#fetch(name);
			this.#files.set(name, file);
			file.catch(() => this.#files.delete(name));
		}
		return file;
	}


	/////////// Helpers

	static async #fetch(name) {
		const response = await fetch(this.url(name));
		if (!response.ok) throw new Error(`${this.url(name)}: HTTP ${response.status}`);
		return response.text();
	}
}
