MIRAI Desktop for Windows
========================

The installer includes the MIRAI web interface and its local backend. It installs per-user in the folder you choose and does not require administrator access.

First launch
------------
1. Start MIRAI from the Start menu or the optional desktop shortcut.
2. To use your own NVIDIA NIM account, open the install folder and copy .env.example to a file named .env.
3. Edit .env and replace the NVIDIA_API_KEY placeholder with your own key. Save the file, then restart MIRAI.
4. Never share the .env file. The setup package includes only a placeholder template and no provider key.

OpenMausBot
-----------
OpenMausBot is a separate local companion linked from MIRAI's Projects section. If installed and running on this device, use the Open companion button. Add an NVIDIA key in OpenMausBot's own App Settings; MIRAI does not copy it.

The desktop build serves MIRAI on this PC only at 127.0.0.1:8765. It does not open a public tunnel.
