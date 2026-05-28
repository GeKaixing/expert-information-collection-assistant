@echo off
REM 以管理员身份运行：为 WSL 桥接服务打开 8899 端口
netsh advfirewall firewall add rule name="WSL Bridge 8899" dir=in protocol=tcp localport=8899 action=allow
echo 防火墙规则已添加
pause
