#define AppName "MIRAI"
#define AppVersion "2.2.0"
#define AppPublisher "Vasu"
#define AppExeName "MIRAI-Windows.exe"

[Setup]
AppId={{B525F1E6-62C0-46F0-B7D5-7C7A0C633B1A}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher={#AppPublisher}
DefaultDirName={localappdata}\Programs\MIRAI
DefaultGroupName=MIRAI
DisableProgramGroupPage=yes
UsePreviousAppDir=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64
ArchitecturesInstallIn64BitMode=x64
OutputDir=..\dist
OutputBaseFilename=MIRAI-Setup
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
UninstallDisplayName=MIRAI
UninstallDisplayIcon={app}\{#AppExeName}
SetupLogging=yes

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Additional shortcuts:"; Flags: unchecked

[Files]
Source: "..\dist\MIRAI-Windows.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "MIRAI.env.example"; DestDir: "{app}"; DestName: ".env.example"; Flags: ignoreversion
Source: "MIRAI-Desktop-README.txt"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\MIRAI"; Filename: "{app}\{#AppExeName}"; WorkingDir: "{app}"
Name: "{autodesktop}\MIRAI"; Filename: "{app}\{#AppExeName}"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#AppExeName}"; Description: "Launch MIRAI"; WorkingDir: "{app}"; Flags: postinstall nowait skipifsilent
