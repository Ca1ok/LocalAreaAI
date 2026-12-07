# LocalAreaAI
Private, browser-only AI for your own devices. No installs, no server. Open the page, enter a group + password.

## Deploy
Upload everything (keep `.nojekyll`), then Settings → Pages → `main` / root.

## What's inside
- **Group chat + projects:** each device taps **Contribute** to run a small/medium model in its own tab (WebGPU). Modes: Fastest, Swarm + merge, Orchestrate (plan → parallel subtasks → merge). Tools: Python, JavaScript, Wikipedia, workspace files, `.zip` attach/download.
- **Big model (`pooled/`):** a pinned copy of Pooled v2.0.0 (MIT, Nehanth Narendrula) that splits ONE large model by layers across the tabs of several devices over WebRTC. Tap **🧩 Big model → Host a big-model room** on the strongest device (Chrome on Mac/PC). The invite link is picked up automatically and shared to the group; other devices tap **Join**. Pooled's own chat, host approval (Allow), QR/invite, Code mode and peer weight sharing all work inside that view.
- Pooled loads PeerJS 1.5.4 from cdn.jsdelivr.net and weights from huggingface.co. See `pooled/NOTICE.md` and Pooled's SECURITY.md before using it with anyone but your own devices.

## Notes
- Host the big room from Chrome (Mac/PC). Safari/iPhone can join and hold a few layers.
- Free the device's memory first: joining the big room offers to unload the small local model.
- Across different networks you may need a TURN relay (not available on GitHub Pages); same Wi-Fi works.

## Dependencies (what is still external)
Everything is in this repo, including the Pooled engine in `pooled/` (no calls to pooled.run). Pooled's room ids use the prefix `lai-room-`, so your rooms can never clash with rooms on pooled.run. Not code but services/libraries I could not copy in (no network where this was built):
- **Libraries from CDNs:** PeerJS 1.5.4 (jsDelivr; drop `peerjs.min.js` into `pooled/vendor/` and it is used instead), WebLLM / Trystero / JSZip (esm.run), Pyodide (jsDelivr), Google Fonts for the chat UI.
- **Services:** PeerJS public broker (0.peerjs.com) and public STUN servers for connecting devices; Nostr relays for the small-model group; Hugging Face for model weights. A fully independent setup would need your own signalling server, which GitHub Pages cannot host.

## Troubleshooting
- **Join group does nothing / page reloads:** open the site from its `https://<user>.github.io/<repo>/` address, not by double-clicking `index.html` (file:// cannot load the scripts). The login screen now shows a message if this is the problem.
- **"Not connected" banner:** the networking library (esm.run) is blocked or offline. You can still use the app on this device; reload once the network or ad-blocker is sorted.

## Who can contribute
- **WebGPU devices** (Chrome/Edge 113+, Chrome 121+ on Android, Safari 26 / iOS 26+, Safari 26 on Mac): run a WebLLM model on the GPU, and can hold layers of a big Pooled model.
- **Everything else** (older phones, Firefox, blocked GPU drivers): the Contribute button switches to CPU mode (wllama 3.6.1, WebAssembly) with a small Qwen3 model. Slow, but these devices receive subtasks in proportion to their measured speed. They cannot hold layers of a big Pooled model, which is WebGPU-only.
- Phones with ≤4 GB reported RAM default to the smallest model.

## Big models
Pooled's catalogue lists Qwen3.8 27B (~17 GB across the room), Qwen3.6 35B MoE (~22.5 GB), plus a 122B MoE and a 'Flash' model (~72 GB). Only the first two are offered by Pooled's own picker; the room refuses to start a model your devices' combined GPU memory can't hold.

## Cloud API
Pool panel → **Connect cloud API**: Anthropic (Claude) or any OpenAI-compatible endpoint (OpenAI, OpenRouter, Groq, or a custom base URL). That device then answers with the cloud model, which the scheduler prefers for planning, answering and merging. The key stays in this browser (session only, unless you tick Remember) and is never sent to other devices. Tick *Let the group use it* only if you accept that other devices' prompts go to the provider on your bill. Calls go straight from the browser; the provider must allow CORS (Anthropic and OpenAI do).

## Joining and leaving
Devices can come and go at any time. Joiners get the group's projects and history. If a device leaves or goes quiet for ~16 s, anything it was working on is moved to the next best device (swarm answers just drop it). If the device that started a multi-step task leaves, that task is not resumed.

## Biggest models
For the largest model, open **🧩 Big model**: Pooled splits layers across WebGPU devices, and on computers that tick *allow disk use* it can run the 125B Flash MoE (about 72 GB, saved to the device's disk once).
