@echo off
REM Run on each extra machine (Windows PC). Needs a llama.cpp build that includes rpc-server.exe.
REM Allow it through Windows Firewall (private network, TCP 50052) the first time.
rpc-server.exe -H 0.0.0.0 -p 50052
