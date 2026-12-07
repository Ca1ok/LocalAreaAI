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
