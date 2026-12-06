# LocalAreaAI
Private AI pool for your own devices: password-protected **groups**, shared **projects** (chats), an agent with **tools**, and an optional **cluster** that splits one big model across machines.

## 1. Website (GitHub Pages)
Upload everything except nothing is secret; keep `.nojekyll`. Settings → Pages → `main` / root. Open the page on each device, enter the same group + password.
Small devices (phone, laptop) can tap **Contribute** to run a small model in the browser (WebGPU) and join the pool.

## 2. Cluster: one big model split across Mac + PC (llama.cpp RPC)
The model is split by layers, so every token goes through every machine and the output is the same as on one big machine. Quality = the model you pick, not which device answers.

1. **PC (worker):** use a llama.cpp build that includes `rpc-server`; run `cluster/start-worker.bat`. Allow TCP 50052 in the firewall (private network).
2. **Mac (host):** `brew install llama.cpp` (or build with `-DGGML_RPC=ON`), then
   `./cluster/start-host.sh "GROUP" "PASSWORD" PC_IP`
   Default model: Qwen3-30B-A3B Q4_K_M. Set `MODEL=unsloth/Qwen3-32B-GGUF:Q4_K_M` for the denser 32B.
3. On the Mac open **http://localhost:8080** (served by the bridge), join the same group. The cluster connects automatically and appears in the pool as a 🧩 gateway. Every other device can now send work to it through the normal group chat.

Notes: keep the Mac tab open (it runs tools such as Python). The bridge checks your group password, so the model isn't usable by others on your Wi-Fi. On a Mac, raise the GPU memory cap if needed: `sudo sysctl iogpu.wired_limit_mb=13000`. Memory is tight with 16 GB + 16 GB: use context ≤ 8192. The iPhone can't host model layers; it is a client and can run a small in-browser model.

## 3. Tools (agent loop, up to 5 steps)
`python` (Pyodide), `javascript`, `wikipedia`, `write_file` / `read_file` / `list_files`, and `web_search` / `fetch_url` (only when the cluster bridge is connected). Attach a file or **.zip** with 📎: zips are unpacked into the workspace and summarised for the model. Files the model creates come back as a **Download .zip** button on the answer.
