using System;
using System.IO;
using System.Reflection;
using System.Threading.Tasks;
using Microsoft.UI;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Imaging;
using Windows.Graphics;
using Windows.Storage.Pickers;
using Windows.UI;
using WinRT.Interop;

namespace AntigravityEnhancer
{
    public sealed partial class MainWindow : Window
    {
        private string _uiLang = InstallerI18n.DetectLanguage();
        private string _backdropMode = "mica";
        private string _appDir = "";
        private string _exePath = "";
        private string _asarPath = "";
        private bool _isInitializing = true;
        private bool _isBusy = false;

        public MainWindow()
        {
            InitializeComponent();
            ConfigureWindow();
            LoadIcons();
            PopulateComboBoxes();
            DetectAndRefreshPath();
            ApplyLocalizedTexts();
            _isInitializing = false;
        }

        private void ConfigureWindow()
        {
            ExtendsContentIntoTitleBar = true;
            SetTitleBar(AppTitleBar);

            var ver = Assembly.GetExecutingAssembly().GetName().Version;
            if (ver != null)
            {
                VersionBadgeText.Text = $"v{ver.Major}.{ver.Minor}.{ver.Build}";
            }

            IntPtr hwnd = WindowNative.GetWindowHandle(this);
            WindowId winId = Win32Interop.GetWindowIdFromWindow(hwnd);
            AppWindow appWin = AppWindow.GetFromWindowId(winId);
            if (appWin != null)
            {
                appWin.Resize(new SizeInt32(600, 560));
                if (appWin.Presenter is OverlappedPresenter presenter)
                {
                    presenter.IsResizable = false;
                    presenter.IsMaximizable = false;
                }
                string ico = Path.Combine(AppContext.BaseDirectory, "Assets", "icon.ico");
                if (File.Exists(ico)) appWin.SetIcon(ico);

                var displayArea = DisplayArea.GetFromWindowId(winId, DisplayAreaFallback.Primary);
                if (displayArea != null)
                {
                    var workArea = displayArea.WorkArea;
                    int x = workArea.X + (workArea.Width - 600) / 2;
                    int y = workArea.Y + (workArea.Height - 560) / 2;
                    appWin.Move(new PointInt32(x, y));
                }
            }
        }

        private void LoadIcons()
        {
            try
            {
                string pngPath = Path.Combine(AppContext.BaseDirectory, "Assets", "icon.png");
                if (File.Exists(pngPath))
                {
                    var bmp = new BitmapImage(new Uri(pngPath));
                    TitleBarIcon.Source = bmp;
                    HeroIcon.Source = bmp;
                }
            }
            catch { }
        }

        private void PopulateComboBoxes()
        {
            LangComboBox.Items.Clear();
            int selectedLangIdx = 0;
            for (int i = 0; i < InstallerI18n.SupportedLanguages.Length; i++)
            {
                string code = InstallerI18n.SupportedLanguages[i];
                LangComboBox.Items.Add(new ComboBoxItem
                {
                    Tag = code,
                    Content = InstallerI18n.GetLanguageNativeLabel(code)
                });
                if (code == _uiLang) selectedLangIdx = i;
            }
            LangComboBox.SelectedIndex = selectedLangIdx;

            RefreshBackdropComboItems();
        }

        private void RefreshBackdropComboItems()
        {
            bool prevInit = _isInitializing;
            _isInitializing = true;
            BackdropComboBox.Items.Clear();
            var modes = new (string Id, string Key)[]
            {
                ("mica", "BackdropMica"),
                ("tabbed", "BackdropMicaAlt"),
                ("acrylic", "BackdropAcrylic"),
                ("none", "BackdropOff")
            };
            int selIdx = 0;
            for (int i = 0; i < modes.Length; i++)
            {
                BackdropComboBox.Items.Add(new ComboBoxItem
                {
                    Tag = modes[i].Id,
                    Content = T(modes[i].Key)
                });
                if (modes[i].Id == _backdropMode) selIdx = i;
            }
            BackdropComboBox.SelectedIndex = selIdx;
            _isInitializing = prevInit;
        }

        private string T(string key) => InstallerI18n.Get(_uiLang, key);

        private void ApplyLocalizedTexts()
        {
            HeroTitleText.Text = T("HeroTitle");
            HeroSubtitleText.Text = T("HeroSubtitle");
            PathLabelText.Text = T("PathLabel");
            BrowseButton.Content = T("BtnBrowse");
            BackdropLabelText.Text = T("BackdropLabel");
            Feature1Text.Text = T("Feature1");
            Feature2Text.Text = T("Feature2");
            Feature3Text.Text = T("Feature3");
            ReleaseNotesButton.Content = T("BtnReleaseNotes");
            RestoreButton.Content = T("BtnRestore");
            InstallButton.Content = T("BtnInstall");
            LogTitleText.Text = T("LogTitle");
            BackButton.Content = T("BtnBack");
            RefreshBackdropComboItems();
            ValidatePathState();
        }

        private void DetectAndRefreshPath()
        {
            var res = InstallService.DetectAntigravity();
            PathTextBox.Text = res.IsValid ? res.AppDir : "";
            ValidatePathState();
        }

        private void ValidatePathState()
        {
            var res = InstallService.InspectDirectory(PathTextBox.Text);
            _appDir = res.AppDir;
            _exePath = res.ExePath;
            _asarPath = res.AsarPath;

            if (res.IsValid)
            {
                StatusPillText.Text = res.IsPatched ? T("BadgePatched") : T("BadgeVerified");
                StatusPill.Background = new SolidColorBrush(Color.FromArgb(40, 76, 195, 138));
                StatusPillText.Foreground = new SolidColorBrush(Color.FromArgb(255, 76, 195, 138));
                InstallButton.IsEnabled = !_isBusy;
                RestoreButton.IsEnabled = !_isBusy;
            }
            else
            {
                StatusPillText.Text = string.IsNullOrEmpty(res.AppDir) ? T("BadgeNotFound") : T("BadgeCheckPath");
                StatusPill.Background = new SolidColorBrush(Color.FromArgb(40, 229, 72, 77));
                StatusPillText.Foreground = new SolidColorBrush(Color.FromArgb(255, 229, 72, 77));
                InstallButton.IsEnabled = false;
                RestoreButton.IsEnabled = false;
            }
        }

        private void LangComboBox_SelectionChanged(object sender, SelectionChangedEventArgs e)
        {
            if (_isInitializing) return;
            if (LangComboBox.SelectedItem is ComboBoxItem item && item.Tag is string code)
            {
                _uiLang = code;
                ApplyLocalizedTexts();
            }
        }

        private void BackdropComboBox_SelectionChanged(object sender, SelectionChangedEventArgs e)
        {
            if (_isInitializing) return;
            if (BackdropComboBox.SelectedItem is ComboBoxItem item && item.Tag is string mode)
            {
                _backdropMode = mode;
            }
        }

        private void PathTextBox_TextChanged(object sender, TextChangedEventArgs e)
        {
            if (!_isInitializing) ValidatePathState();
        }

        private async void BrowseButton_Click(object sender, RoutedEventArgs e)
        {
            var picker = new FolderPicker();
            picker.FileTypeFilter.Add("*");
            IntPtr hwnd = WindowNative.GetWindowHandle(this);
            InitializeWithWindow.Initialize(picker, hwnd);
            var folder = await picker.PickSingleFolderAsync();
            if (folder != null)
            {
                PathTextBox.Text = folder.Path;
            }
        }

        private async void ReleaseNotesButton_Click(object sender, RoutedEventArgs e)
        {
            string notes = InstallService.ReadLocalizedChangelogSummary(_uiLang);
            if (string.IsNullOrWhiteSpace(notes)) notes = HeroSubtitleText.Text;

            var dialog = new ContentDialog
            {
                Title = T("WhatsNewTitle"),
                Content = new ScrollViewer
                {
                    MaxHeight = 260,
                    Content = new TextBlock
                    {
                        Text = notes,
                        TextWrapping = TextWrapping.Wrap,
                        FontSize = 13,
                        LineHeight = 20
                    }
                },
                CloseButtonText = T("BtnClose"),
                XamlRoot = Content.XamlRoot
            };
            await dialog.ShowAsync();
        }

        private void InstallButton_Click(object sender, RoutedEventArgs e) => RunOperationAsync(isRestore: false);
        private void RestoreButton_Click(object sender, RoutedEventArgs e) => RunOperationAsync(isRestore: true);

        private void BackButton_Click(object sender, RoutedEventArgs e)
        {
            Step2Panel.Visibility = Visibility.Collapsed;
            Step1Panel.Visibility = Visibility.Visible;
            ValidatePathState();
        }

        private void AppendLog(string msg, bool isError)
        {
            string ts = DateTime.Now.ToString("HH:mm:ss");
            var tb = new TextBlock
            {
                Text = $"[{ts}]  {msg}",
                FontSize = 12,
                TextWrapping = TextWrapping.Wrap,
                Foreground = isError
                    ? new SolidColorBrush(Color.FromArgb(255, 229, 72, 77))
                    : (Brush)Application.Current.Resources["TextFillColorSecondaryBrush"]
            };
            LogItemsPanel.Children.Add(tb);
            LogScrollViewer.ChangeView(null, LogScrollViewer.ScrollableHeight, null);
        }

        private async void RunOperationAsync(bool isRestore)
        {
            if (_isBusy || string.IsNullOrEmpty(_asarPath)) return;
            _isBusy = true;
            LangComboBox.IsEnabled = false;
            BackButton.Visibility = Visibility.Collapsed;
            LogItemsPanel.Children.Clear();
            InstallProgressBar.Value = 0;
            InstallProgressBar.ClearValue(ProgressBar.ForegroundProperty);
            ProgressPercentText.Text = "0%";

            string prep = isRestore ? T("PrepRestore") : T("PrepInstall");
            RunTitleText.Text = isRestore ? T("RunRestoreTitle") : T("RunInstallTitle");
            RunStatusText.Text = prep;
            AppendLog(prep, false);

            Step1Panel.Visibility = Visibility.Collapsed;
            Step2Panel.Visibility = Visibility.Visible;

            try
            {
                string appDir = _appDir;
                string exePath = _exePath;
                string asarPath = _asarPath;
                string lang = _uiLang;
                string backdrop = _backdropMode;

                void Report(int pct, string msg)
                {
                    DispatcherQueue.TryEnqueue(() =>
                    {
                        InstallProgressBar.Value = pct;
                        ProgressPercentText.Text = $"{pct}%";
                        if (!string.IsNullOrEmpty(msg))
                        {
                            RunStatusText.Text = msg;
                            AppendLog(msg, false);
                        }
                    });
                }

                await Task.Run(() =>
                {
                    if (isRestore) InstallService.Restore(asarPath, Report, T);
                    else InstallService.Install(appDir, asarPath, lang, backdrop, Report, T);
                });

                AppendLog(T("LogLaunching"), false);
                await Task.Delay(650);
                InstallService.LaunchAntigravity(exePath, appDir);
                Application.Current.Exit();
            }
            catch (Exception ex)
            {
                _isBusy = false;
                LangComboBox.IsEnabled = true;
                RunTitleText.Text = T("ErrStatus");
                RunStatusText.Text = ex.Message;
                InstallProgressBar.Foreground = new SolidColorBrush(Color.FromArgb(255, 229, 72, 77));
                AppendLog(T("ErrPrefix") + ex.Message, true);
                BackButton.Visibility = Visibility.Visible;
            }
        }
    }
}
