using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using Microsoft.Win32;

namespace AntigravityEnhancer
{
    public sealed class AntigravityDetectionResult
    {
        public string AppDir { get; set; } = "";
        public string ExePath { get; set; } = "";
        public string AsarPath { get; set; } = "";
        public bool IsValid { get; set; }
        public bool IsPatched { get; set; }
    }

    public static class InstallService
    {
        private static readonly string[] ModuleFiles = new string[]
        {
            "manifest.json",
            "main-enhancer.js",
            "renderer-enhancer.js",
            "gsap-core.js",
            "dictionaries.json",
            "asar-patcher.js",
            "auto-repatch.js",
            "CHANGELOG.md"
        };

        public static string GetEnhancerDir()
        {
            string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
            return Path.Combine(appData, "Antigravity", "enhancer");
        }

        public static AntigravityDetectionResult InspectDirectory(string dir)
        {
            string trimmed = (dir ?? "").Trim();
            if (string.IsNullOrEmpty(trimmed)) return new AntigravityDetectionResult();

            string exe = Path.Combine(trimmed, "Antigravity.exe");
            string asar = Path.Combine(trimmed, "resources", "app.asar");
            bool valid = File.Exists(exe) && File.Exists(asar);
            bool patched = false;
            if (valid)
            {
                try { patched = AsarMicroPatcher.IsBootstrapped(asar); } catch { patched = false; }
            }
            return new AntigravityDetectionResult
            {
                AppDir = trimmed,
                ExePath = exe,
                AsarPath = asar,
                IsValid = valid,
                IsPatched = patched
            };
        }

        public static AntigravityDetectionResult DetectAntigravity()
        {
            var candidates = new List<string>();
            string localApp = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string progFiles = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            string progFiles86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);

            try
            {
                using (var key = Registry.CurrentUser.OpenSubKey(@"Software\AntigravityEnhancer"))
                {
                    if (key != null)
                    {
                        string saved = key.GetValue("AppDir") as string;
                        if (!string.IsNullOrEmpty(saved)) candidates.Add(saved);
                    }
                }
            }
            catch { }

            candidates.Add(Path.Combine(localApp, "Programs", "Antigravity"));
            candidates.Add(Path.Combine(localApp, "Programs", "antigravity"));
            candidates.Add(Path.Combine(progFiles, "Antigravity"));
            candidates.Add(Path.Combine(progFiles86, "Antigravity"));

            string[] regRoots = new string[]
            {
                @"Software\Microsoft\Windows\CurrentVersion\Uninstall",
                @"Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall"
            };
            foreach (RegistryHive hive in new[] { RegistryHive.CurrentUser, RegistryHive.LocalMachine })
            {
                foreach (string regRoot in regRoots)
                {
                    try
                    {
                        using (var baseKey = RegistryKey.OpenBaseKey(hive, RegistryView.Default))
                        using (var uninst = baseKey.OpenSubKey(regRoot))
                        {
                            if (uninst == null) continue;
                            foreach (string subName in uninst.GetSubKeyNames())
                            {
                                try
                                {
                                    using (var sub = uninst.OpenSubKey(subName))
                                    {
                                        string disp = (sub?.GetValue("DisplayName") as string) ?? "";
                                        string loc = (sub?.GetValue("InstallLocation") as string) ?? "";
                                        if (disp.IndexOf("Antigravity", StringComparison.OrdinalIgnoreCase) >= 0 && !string.IsNullOrEmpty(loc))
                                        {
                                            candidates.Add(loc.Trim('"').TrimEnd('\\'));
                                        }
                                    }
                                }
                                catch { }
                            }
                        }
                    }
                    catch { }
                }
            }

            foreach (string c in candidates)
            {
                var res = InspectDirectory(c);
                if (res.IsValid) return res;
            }
            return new AntigravityDetectionResult();
        }

        public static void Install(string appDir, string asarPath, string language, string windowBackdrop, Action<int, string> reportProgress, Func<string, string> tr)
        {
            string enhancerDir = GetEnhancerDir();
            string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string legacyLauncherDir = Path.Combine(localAppData, "AntigravityEnhancer");

            Thread.Sleep(150);
            reportProgress(15, tr("ProgKill"));
            CloseAntigravityProcesses();
            Thread.Sleep(300);

            reportProgress(38, tr("ProgDeploy"));
            Directory.CreateDirectory(enhancerDir);
            string disabledFlag = Path.Combine(enhancerDir, "disabled.flag");
            if (File.Exists(disabledFlag)) { try { File.Delete(disabledFlag); } catch { } }
            string stateFile = Path.Combine(enhancerDir, "state.json");
            if (File.Exists(stateFile)) { try { File.Delete(stateFile); } catch { } }

            foreach (string mf in ModuleFiles)
            {
                ExtractEmbeddedGzip("enhancer_" + mf + ".gz", Path.Combine(enhancerDir, mf), tr);
            }

            UpdateUserPreferences(enhancerDir, language, windowBackdrop);

            reportProgress(70, tr("ProgAsar"));
            AsarMicroPatcher.EnsureBootstrapped(asarPath, false);

            RegisterAutoRepatchTask(appDir, enhancerDir);

            using (var key = Registry.CurrentUser.CreateSubKey(@"Software\AntigravityEnhancer"))
            {
                key?.SetValue("AppDir", appDir);
            }

            if (Directory.Exists(legacyLauncherDir))
            {
                try { Directory.Delete(legacyLauncherDir, true); } catch { }
            }

            reportProgress(90, tr("ProgClean"));
            PurgeCacheDirectories();
            Thread.Sleep(150);

            reportProgress(100, tr("ProgInstallDone"));
        }

        public static void Restore(string asarPath, Action<int, string> reportProgress, Func<string, string> tr)
        {
            string enhancerDir = GetEnhancerDir();
            string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string legacyLauncherDir = Path.Combine(localAppData, "AntigravityEnhancer");

            Thread.Sleep(150);
            reportProgress(15, tr("ProgKill"));
            CloseAntigravityProcesses();
            Thread.Sleep(300);

            reportProgress(48, tr("ProgRestoring"));
            UnregisterAutoRepatchTask();
            try
            {
                if (Directory.Exists(enhancerDir))
                    File.WriteAllText(Path.Combine(enhancerDir, "disabled.flag"), "restored-vanilla\n");
            }
            catch { }
            AsarMicroPatcher.UnpatchVanilla(asarPath);

            if (Directory.Exists(legacyLauncherDir))
            {
                try { Directory.Delete(legacyLauncherDir, true); } catch { }
            }

            reportProgress(88, tr("ProgClean"));
            PurgeCacheDirectories();
            Thread.Sleep(150);

            reportProgress(100, tr("ProgRestoreDone"));
        }

        public static void LaunchAntigravity(string exePath, string appDir)
        {
            if (string.IsNullOrEmpty(exePath) || !File.Exists(exePath)) return;
            try
            {
                Process.Start(new ProcessStartInfo
                {
                    FileName = exePath,
                    WorkingDirectory = appDir,
                    UseShellExecute = true
                });
            }
            catch { }
        }

        public static string ReadLocalizedChangelogSummary(string lang)
        {
            try
            {
                string md = ReadEmbeddedGzipText("enhancer_CHANGELOG.md.gz");
                var parsed = InstallerI18n.ParseLatestChangelogMarkdown(md);
                List<string> bullets = null;
                if (!string.IsNullOrEmpty(lang) && parsed.TryGetValue(lang, out var loc)) bullets = loc;
                else if (parsed.TryGetValue("en", out var en)) bullets = en;
                if (bullets == null || bullets.Count == 0) return "";
                var formatted = new List<string>();
                foreach (string b in bullets) formatted.Add("• " + b);
                return string.Join("\n", formatted);
            }
            catch { return ""; }
        }

        private static void UpdateUserPreferences(string enhancerDir, string language, string windowBackdrop)
        {
            try
            {
                string userDir = Path.Combine(enhancerDir, "user-data");
                Directory.CreateDirectory(userDir);
                string prefPath = Path.Combine(userDir, "preferences.json");

                var dict = new Dictionary<string, object>();
                if (File.Exists(prefPath))
                {
                    try
                    {
                        var existing = JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(File.ReadAllText(prefPath, Encoding.UTF8));
                        if (existing != null)
                        {
                            foreach (var kv in existing) dict[kv.Key] = kv.Value;
                        }
                    }
                    catch { }
                }

                if (!string.IsNullOrEmpty(language) && (!dict.ContainsKey("language") || string.IsNullOrEmpty(dict["language"]?.ToString())))
                {
                    dict["language"] = language;
                }
                dict["windowBackdrop"] = string.IsNullOrEmpty(windowBackdrop) ? "mica" : windowBackdrop;

                string json = JsonSerializer.Serialize(dict, new JsonSerializerOptions { WriteIndented = true });
                File.WriteAllText(prefPath, json, new UTF8Encoding(false));
            }
            catch { }
        }

        private static void CloseAntigravityProcesses()
        {
            Process[] procs = Process.GetProcessesByName("Antigravity");
            if (procs != null && procs.Length > 0)
            {
                foreach (Process p in procs)
                {
                    try { p.CloseMainWindow(); } catch { }
                }
                for (int i = 0; i < 6; i++)
                {
                    Thread.Sleep(450);
                    if (Process.GetProcessesByName("Antigravity").Length == 0) break;
                }
                foreach (Process p in Process.GetProcessesByName("Antigravity"))
                {
                    try { p.Kill(); } catch { }
                }
            }
        }

        private static void RegisterAutoRepatchTask(string appDir, string enhancerDir)
        {
            try
            {
                string exePath = Path.Combine(appDir, "Antigravity.exe");
                string scriptPath = Path.Combine(enhancerDir, "auto-repatch.js");
                string psWrapperPath = Path.Combine(enhancerDir, "auto-repatch.ps1");
                string vbsWrapperPath = Path.Combine(enhancerDir, "auto-repatch.vbs");

                string psBody =
                    "$ErrorActionPreference = 'SilentlyContinue'\r\n" +
                    "if (-not (Get-Process Antigravity -ErrorAction SilentlyContinue)) {\r\n" +
                    "  $env:ELECTRON_RUN_AS_NODE = '1'\r\n" +
                    "  & '" + exePath.Replace("'", "''") + "' '" + scriptPath.Replace("'", "''") + "'\r\n" +
                    "}\r\n";
                File.WriteAllText(psWrapperPath, psBody, new UTF8Encoding(false));

                string vbsBody =
                    "On Error Resume Next\r\n" +
                    "Set wmi = GetObject(\"winmgmts:\\\\.\\root\\cimv2\")\r\n" +
                    "Set procs = wmi.ExecQuery(\"Select ProcessId from Win32_Process where Name='Antigravity.exe'\")\r\n" +
                    "If procs.Count = 0 Then\r\n" +
                    "  Set sh = CreateObject(\"WScript.Shell\")\r\n" +
                    "  sh.Environment(\"PROCESS\")(\"ELECTRON_RUN_AS_NODE\") = \"1\"\r\n" +
                    "  sh.Run \"\"\"" + exePath + "\"\" \"\"" + scriptPath + "\"\"\", 0, False\r\n" +
                    "End If\r\n";
                File.WriteAllText(vbsWrapperPath, vbsBody, Encoding.ASCII);

                string tr = "wscript.exe //B //Nologo \"" + vbsWrapperPath + "\"";
                var psi = new ProcessStartInfo("schtasks.exe", "/Create /F /TN \"AntigravityEnhancerAutoRepatch\" /SC HOURLY /MO 1 /RL LIMITED /TR \"" + tr.Replace("\"", "\\\"") + "\"")
                {
                    CreateNoWindow = true,
                    UseShellExecute = false
                };
                using (Process p = Process.Start(psi))
                {
                    p?.WaitForExit(5000);
                }
            }
            catch { }
        }

        private static void UnregisterAutoRepatchTask()
        {
            try
            {
                string enhancerDir = GetEnhancerDir();
                string psWrapperPath = Path.Combine(enhancerDir, "auto-repatch.ps1");
                string vbsWrapperPath = Path.Combine(enhancerDir, "auto-repatch.vbs");
                if (File.Exists(psWrapperPath)) { try { File.Delete(psWrapperPath); } catch { } }
                if (File.Exists(vbsWrapperPath)) { try { File.Delete(vbsWrapperPath); } catch { } }

                var psi = new ProcessStartInfo("schtasks.exe", "/Delete /TN \"AntigravityEnhancerAutoRepatch\" /F")
                {
                    CreateNoWindow = true,
                    UseShellExecute = false
                };
                using (Process p = Process.Start(psi))
                {
                    p?.WaitForExit(5000);
                }
            }
            catch { }
        }

        private static void ExtractEmbeddedGzip(string resourceName, string outputPath, Func<string, string> tr)
        {
            using (Stream resStream = Assembly.GetExecutingAssembly().GetManifestResourceStream(resourceName))
            {
                if (resStream == null)
                    throw new FileNotFoundException(string.Format(tr("ErrMissingResFmt"), resourceName));

                using (var gz = new GZipStream(resStream, CompressionMode.Decompress))
                using (var fs = new FileStream(outputPath, FileMode.Create, FileAccess.Write, FileShare.None))
                {
                    gz.CopyTo(fs);
                }
            }
        }

        private static string ReadEmbeddedGzipText(string resourceName)
        {
            using (Stream resStream = Assembly.GetExecutingAssembly().GetManifestResourceStream(resourceName))
            {
                if (resStream == null) return "";
                using (var gz = new GZipStream(resStream, CompressionMode.Decompress))
                using (var sr = new StreamReader(gz, Encoding.UTF8))
                {
                    return sr.ReadToEnd();
                }
            }
        }

        private static void PurgeCacheDirectories()
        {
            string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
            string baseCache = Path.Combine(appData, "Antigravity");
            foreach (string name in new[] { "Cache", "Code Cache", "GPUCache" })
            {
                string t = Path.Combine(baseCache, name);
                if (Directory.Exists(t)) { try { Directory.Delete(t, true); } catch { } }
            }
        }
    }
}
