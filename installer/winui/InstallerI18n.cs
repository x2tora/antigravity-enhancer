using System;
using System.Collections.Generic;
using System.Globalization;

namespace AntigravityEnhancer
{
    public static class InstallerI18n
    {
        public static readonly string[] SupportedLanguages = new string[]
        {
            "en", "ko", "ja", "zh-CN", "zh-TW", "es", "fr", "de", "ru",
            "pt-BR", "vi", "it", "id", "tr", "pl"
        };

        public static string GetLanguageNativeLabel(string lang)
        {
            switch (lang)
            {
                case "ko": return "한국어";
                case "ja": return "日本語";
                case "zh-CN": return "简体中文";
                case "zh-TW": return "繁體中文";
                case "es": return "Español";
                case "fr": return "Français";
                case "de": return "Deutsch";
                case "ru": return "Русский";
                case "pt-BR": return "Português (BR)";
                case "vi": return "Tiếng Việt";
                case "it": return "Italiano";
                case "id": return "Bahasa Indonesia";
                case "tr": return "Türkçe";
                case "pl": return "Polski";
                default: return "English";
            }
        }

        public static string ResolveCultureCode(string cultureName, string twoLetterIso)
        {
            string name = (cultureName ?? "").Trim();
            string lower = name.ToLowerInvariant();
            string iso = (twoLetterIso ?? "").Trim().ToLowerInvariant();

            if (lower.StartsWith("ko")) return "ko";
            if (lower.StartsWith("ja")) return "ja";
            if (lower.StartsWith("zh"))
            {
                if (lower.Contains("hant") || lower.Contains("-tw") || lower.Contains("-hk") || lower.Contains("-mo"))
                    return "zh-TW";
                return "zh-CN";
            }
            if (lower.StartsWith("es")) return "es";
            if (lower.StartsWith("fr")) return "fr";
            if (lower.StartsWith("de")) return "de";
            if (lower.StartsWith("ru")) return "ru";
            if (lower.StartsWith("pt")) return "pt-BR";
            if (lower.StartsWith("vi")) return "vi";
            if (lower.StartsWith("it")) return "it";
            if (lower.StartsWith("id") || lower.StartsWith("in-")) return "id";
            if (lower.StartsWith("tr")) return "tr";
            if (lower.StartsWith("pl")) return "pl";

            if (iso == "ko") return "ko";
            if (iso == "ja") return "ja";
            if (iso == "zh") return "zh-CN";
            if (iso == "es") return "es";
            if (iso == "fr") return "fr";
            if (iso == "de") return "de";
            if (iso == "ru") return "ru";
            if (iso == "pt") return "pt-BR";
            if (iso == "vi") return "vi";
            if (iso == "it") return "it";
            if (iso == "id" || iso == "in") return "id";
            if (iso == "tr") return "tr";
            if (iso == "pl") return "pl";
            return "en";
        }

        public static string DetectLanguage()
        {
            try
            {
                string envLang = Environment.GetEnvironmentVariable("ANTIGRAVITY_ENHANCER_LANG");
                if (string.IsNullOrEmpty(envLang)) envLang = Environment.GetEnvironmentVariable("ANTIGRAVITY_INSTALLER_LANG");
                if (!string.IsNullOrEmpty(envLang))
                {
                    foreach (string s in SupportedLanguages)
                    {
                        if (string.Equals(s, envLang, StringComparison.OrdinalIgnoreCase))
                            return s;
                    }
                    return ResolveCultureCode(envLang, envLang);
                }

                CultureInfo ui = CultureInfo.CurrentUICulture;
                if (ui == null || string.IsNullOrEmpty(ui.Name)) ui = CultureInfo.InstalledUICulture;
                if (ui == null) return "en";
                return ResolveCultureCode(ui.Name, ui.TwoLetterISOLanguageName);
            }
            catch { return "en"; }
        }

        private static readonly Dictionary<string, Dictionary<string, string>> Tables = BuildTables();

        private static void AddAll(Dictionary<string, Dictionary<string, string>> t, string key,
            string en, string ko, string ja, string zhCn, string zhTw, string es, string fr, string de, string ru)
        {
            t["en"][key] = en;
            t["ko"][key] = ko;
            t["ja"][key] = ja;
            t["zh-CN"][key] = zhCn;
            t["zh-TW"][key] = zhTw;
            t["es"][key] = es;
            t["fr"][key] = fr;
            t["de"][key] = de;
            t["ru"][key] = ru;
        }

        private static void AddExt(Dictionary<string, Dictionary<string, string>> t, string key,
            string ptBr, string vi, string it, string id, string tr, string pl)
        {
            t["pt-BR"][key] = ptBr;
            t["vi"][key] = vi;
            t["it"][key] = it;
            t["id"][key] = id;
            t["tr"][key] = tr;
            t["pl"][key] = pl;
        }

        private static Dictionary<string, Dictionary<string, string>> BuildTables()
        {
            var t = new Dictionary<string, Dictionary<string, string>>(StringComparer.OrdinalIgnoreCase);
            foreach (string lang in SupportedLanguages)
            {
                t[lang] = new Dictionary<string, string>(StringComparer.Ordinal);
            }

            AddAll(t, "HeroTitle",
                "Antigravity Language & WinUI Patch",
                "Antigravity 다국어 · WinUI 패치",
                "Antigravity 多言語・WinUI パッチ",
                "Antigravity 多语言与 WinUI 补丁",
                "Antigravity 多語言與 WinUI 修補",
                "Parche de idioma y WinUI de Antigravity",
                "Patch langue et WinUI Antigravity",
                "Antigravity Sprach- & WinUI-Patch",
                "Патч локализации и WinUI Antigravity");

            AddAll(t, "HeroSubtitle",
                "15-language real-time UI localization, model quota HUD, and native Windows 11 Mica translucency.",
                "15개 언어 실시간 UI 번역, 모델 사용량 HUD 및 Windows 11 WinUI 반투명 효과를 적용합니다.",
                "15言語リアルタイムUI翻訳、クォータHUD、Windows 11 WinUI 半透明効果を適用します。",
                "应用 15 种语言实时界面翻译、模型配额悬浮组件与 Windows 11 WinUI 半透明材质。",
                "套用 15 種語言即時介面翻譯、模型配額面板與 Windows 11 WinUI 半透明材質。",
                "Localización en 15 idiomas en tiempo real, HUD de cuota y transparencia Mica de Windows 11.",
                "Traduction en 15 langues en temps réel, HUD de quota et transparence Mica Windows 11.",
                "Echtzeit-Lokalisierung in 15 Sprachen, Kontingent-HUD und Windows 11 Mica-Transparenz.",
                "Локализация на 15 языков, HUD квот моделей и полупрозрачность Windows 11 Mica.");

            AddAll(t, "BadgeVerified",
                "Detected", "자동 인식됨", "自動検出", "已自动识别", "已自動識別", "Detectado", "Détecté", "Erkannt", "Обнаружено");

            AddAll(t, "BadgePatched",
                "Patch Active", "패치 적용됨", "適用済み", "补丁已生效", "修補已生效", "Parche activo", "Patch actif", "Patch aktiv", "Патч активен");

            AddAll(t, "BadgeNotFound",
                "Not Found", "경로 미감지", "未検出", "未检测到", "未偵測到", "No detectado", "Introuvable", "Nicht gefunden", "Не найдено");

            AddAll(t, "BadgeCheckPath",
                "Invalid Path", "경로 확인 필요", "パス要確認", "路径无效", "路徑無效", "Ruta no válida", "Chemin invalide", "Ungültiger Pfad", "Неверный путь");

            AddAll(t, "PathLabel",
                "Installation Directory", "설치 경로", "インストール先", "安装路径", "安裝路徑", "Carpeta de instalación", "Dossier d’installation", "Installationspfad", "Папка установки");

            AddAll(t, "BtnBrowse",
                "Browse...", "찾아보기...", "参照...", "浏览...", "瀏覽...", "Examinar...", "Parcourir...", "Durchsuchen...", "Обзор...");

            AddAll(t, "BrowseDesc",
                "Select the Antigravity installation folder",
                "Antigravity가 설치된 폴더를 선택하세요",
                "Antigravity のインストール先フォルダを選択してください",
                "请选择 Antigravity 安装文件夹",
                "請選擇 Antigravity 安裝資料夾",
                "Seleccione la carpeta de instalación de Antigravity",
                "Sélectionnez le dossier d’installation d’Antigravity",
                "Wählen Sie den Installationsordner von Antigravity",
                "Выберите папку установки Antigravity");

            AddAll(t, "BackdropLabel",
                "Window Translucent Material (Windows 11)",
                "앱 창 WinUI 반투명 효과 (Windows 11)",
                "ウィンドウ半透明効果 (Windows 11)",
                "窗口 WinUI 半透明材质 (Windows 11)",
                "視窗 WinUI 半透明材質 (Windows 11)",
                "Material translúcido de ventana (Windows 11)",
                "Matériau translucide (Windows 11)",
                "Transluzentes Fenster (Windows 11)",
                "Полупрозрачность окна (Windows 11)");

            AddAll(t, "BackdropMica",
                "Mica (Recommended)", "Mica (권장)", "Mica (推奨)", "Mica (推荐)", "Mica (建議)", "Mica (Recomendado)", "Mica (Recommandé)", "Mica (Empfohlen)", "Mica (Рекомендуется)");

            AddAll(t, "BackdropMicaAlt",
                "Mica Alt", "Mica Alt", "Mica Alt", "Mica Alt", "Mica Alt", "Mica Alt", "Mica Alt", "Mica Alt", "Mica Alt");

            AddAll(t, "BackdropAcrylic",
                "Acrylic (Blurred Glass)", "Acrylic (투명 블러)", "Acrylic (半透明ぼかし)", "Acrylic (毛玻璃半透明)", "Acrylic (毛玻璃半透明)", "Acrylic (Desenfoque)", "Acrylic (Flou)", "Acrylic (Milchglas)", "Acrylic (Размытие)");

            AddAll(t, "BackdropOff",
                "Off (Opaque)", "끄기 (불투명)", "オフ (不透明)", "关闭 (不透明)", "關閉 (不透明)", "Desactivado", "Désactivé", "Aus (Deckend)", "Выкл (Непрозрачный)");

            AddAll(t, "Feature1",
                "15-language zero-restart localization", "15개 언어 재시작 없는 즉시 번역", "15言語の再起動なし即時翻訳", "15 种语言免重启实时翻译", "15 種語言免重啟即時翻譯", "Traducción instantánea en 15 idiomas", "Traduction instantanée en 15 langues", "Sofortige Übersetzung in 15 Sprachen", "Мгновенный перевод на 15 языков");
            AddAll(t, "Feature2",
                "Real-time model quota HUD & 1-click updater", "실시간 모델 사용량 HUD · 원클릭 업데이트", "リアルタイム使用量 HUD・ワンクリック更新", "实时模型配额 HUD 与一键应用内更新", "即時模型配額 HUD 與一鍵應用程式內更新", "HUD de cuota en tiempo real y actualización rápida", "HUD de quota temps réel et mise à jour directe", "Echtzeit-Kontingent-HUD & 1-Klick-Update", "HUD квот в реальном времени и автообновление");
            AddAll(t, "Feature3",
                "Windows 11 WinUI Mica / Acrylic window backdrop", "Windows 11 WinUI Mica · Acrylic 창 반투명 효과", "Windows 11 WinUI Mica・Acrylic 半透明ウィンドウ", "Windows 11 WinUI Mica / Acrylic 窗口半透明背景", "Windows 11 WinUI Mica / Acrylic 視窗半透明背景", "Fondo translúcido WinUI Mica / Acrylic", "Arrière-plan translucide WinUI Mica / Acrylic", "WinUI Mica / Acrylic Fenster-Hintergrund", "Полупрозрачный фон окна WinUI Mica / Acrylic");

            AddAll(t, "BtnReleaseNotes",
                "Release Notes", "변경 사항", "変更履歴", "更新日志", "變更紀錄", "Novedades", "Nouveautés", "Änderungen", "Что нового");

            AddAll(t, "BtnClose",
                "Close", "닫기", "閉じる", "关闭", "關閉", "Cerrar", "Fermer", "Schließen", "Закрыть");

            AddAll(t, "WhatsNewTitle",
                "What's Changed", "변경 사항 요약", "主な変更点", "更新摘要", "變更摘要", "Novedades", "Nouveautés", "Änderungen", "Что нового");

            AddAll(t, "BtnInstall",
                "Install / Update", "설치 · 업데이트", "インストール / 更新", "安装 / 更新", "安裝 / 更新", "Instalar / Actualizar", "Installer / Mettre à jour", "Installieren / Aktualisieren", "Установить / Обновить");

            AddAll(t, "BtnRestore",
                "Restore Original", "원본 복구", "オリジナルに戻す", "恢复原版", "還原原版", "Restaurar original", "Restaurer l’original", "Original wiederherstellen", "Восстановить оригинал");

            AddAll(t, "BtnBack",
                "Back", "돌아가기", "戻る", "返回", "返回", "Volver", "Retour", "Zurück", "Назад");

            AddAll(t, "RunInstallTitle",
                "Installing Patch", "패치 설치 진행 중", "パッチを適用しています", "正在安装补丁", "正在安裝修補", "Instalando parche", "Installation du patch", "Patch wird installiert", "Установка патча");

            AddAll(t, "RunRestoreTitle",
                "Restoring Original", "원본 복구 진행 중", "オリジナルを復元しています", "正在恢复原版", "正在還原原版", "Restaurando original", "Restauration de l’original", "Original wird wiederhergestellt", "Восстановление оригинала");

            AddAll(t, "LogTitle",
                "Activity Log", "작업 로그", "作業ログ", "操作日志", "作業日誌", "Registro de actividad", "Journal d’activité", "Aktivitätsprotokoll", "Журнал операций");

            AddAll(t, "PrepInstall",
                "Preparing installation...", "패치 설치를 준비합니다...", "インストールの準備中...", "正在准备安装...", "正在準備安裝...", "Preparando instalación...", "Préparation...", "Installation wird vorbereitet...", "Подготовка установки...");

            AddAll(t, "PrepRestore",
                "Preparing restore...", "원본 복구를 준비합니다...", "復元の準備中...", "正在准备恢复...", "正在準備還原...", "Preparando restauración...", "Préparation de la restauration...", "Wiederherstellung wird vorbereitet...", "Подготовка восстановления...");

            AddAll(t, "ProgKill",
                "Closing running Antigravity processes...", "실행 중인 Antigravity 종료 중...", "実行中の Antigravity を終了中...", "正在关闭运行中的 Antigravity...", "正在關閉執行中的 Antigravity...", "Cerrando procesos de Antigravity...", "Fermeture d’Antigravity...", "Antigravity wird beendet...", "Завершение процессов Antigravity...");

            AddAll(t, "ProgDeploy",
                "Deploying language, quota & WinUI modules...", "다국어 및 WinUI 패치 모듈 배치 중...", "翻訳・WinUI モジュールを配置中...", "正在部署多语言与 WinUI 模块...", "正在部署多語言與 WinUI 模組...", "Copiando módulos del parche...", "Déploiement des modules...", "Patch-Module werden bereitgestellt...", "Копирование модулей патча...");

            AddAll(t, "ProgAsar",
                "Applying lossless bootstrapper to app.asar...", "app.asar 부트스트랩 적용 중...", "app.asar にブートストラップを適用中...", "正在向 app.asar 写入引导程序...", "正在向 app.asar 寫入引導程式...", "Aplicando arranque en app.asar...", "Application sur app.asar...", "Bootstrapper wird auf app.asar angewendet...", "Применение загрузчика к app.asar...");

            AddAll(t, "ProgClean",
                "Refreshing application cache...", "캐시 정리 중...", "キャッシュを整理中...", "正在清理应用缓存...", "正在清理應用快取...", "Limpiando caché...", "Nettoyage du cache...", "Cache wird bereinigt...", "Очистка кэша...");

            AddAll(t, "ProgInstallDone",
                "Patch installed. Restarting Antigravity...", "설치 완료 · Antigravity 자동 재시작 중...", "完了しました。Antigravity を再起動します...", "安装完成，正在自动重启 Antigravity...", "安裝完成，正在自動重新啟動 Antigravity...", "Parche instalado. Reiniciando...", "Patch installé. Redémarrage...", "Patch installiert. Neustart...", "Патч установлен. Перезапуск...");

            AddAll(t, "ProgRestoring",
                "Restoring original application files...", "원본 애플리케이션 파일 복원 중...", "オリジナルファイルを復元中...", "正在恢复原始应用文件...", "正在還原原始應用檔案...", "Restaurando archivos originales...", "Restauration des fichiers d’origine...", "Originaldateien werden wiederhergestellt...", "Восстановление оригинальных файлов...");

            AddAll(t, "ProgRestoreDone",
                "Original restored. Restarting Antigravity...", "복구 완료 · Antigravity 자동 재시작 중...", "復元完了。Antigravity を再起動します...", "已恢复原版，正在自动重启 Antigravity...", "已還原原版，正在自動重新啟動 Antigravity...", "Original restaurado. Reiniciando...", "Original restauré. Redémarrage...", "Original wiederhergestellt. Neustart...", "Оригинал восстановлен. Перезапуск...");

            AddAll(t, "ErrStatus",
                "Operation could not be completed", "작업을 완료하지 못했습니다", "処理を完了できませんでした", "操作未能完成", "作業未能完成", "No se pudo completar la operación", "L’opération a échoué", "Vorgang fehlgeschlagen", "Не удалось завершить операцию");

            AddAll(t, "ErrPrefix",
                "Error: ", "오류: ", "エラー: ", "错误: ", "錯誤: ", "Error: ", "Erreur : ", "Fehler: ", "Ошибка: ");

            AddAll(t, "ErrMissingResFmt",
                "Embedded resource not found: {0}", "내장 리소스를 찾을 수 없습니다: {0}", "埋め込みリソースが見つかりません: {0}", "找不到内置资源: {0}", "找不到內建資源: {0}", "Recurso incrustado no encontrado: {0}", "Ressource intégrée introuvable : {0}", "Eingebettete Ressource fehlt: {0}", "Встроенный ресурс не найден: {0}");

            AddAll(t, "LogLaunching",
                "Launching Antigravity", "Antigravity 실행 중", "Antigravity を起動しています", "正在启动 Antigravity", "正在啟動 Antigravity", "Iniciando Antigravity", "Lancement d’Antigravity", "Antigravity wird gestartet", "Запуск Antigravity");

            // Extended 6 languages
            AddExt(t, "HeroTitle", "Patch de idioma e WinUI do Antigravity", "Bản vá đa ngôn ngữ & WinUI Antigravity", "Patch lingua e WinUI per Antigravity", "Patch bahasa & WinUI Antigravity", "Antigravity Dil ve WinUI Yaması", "Łatka języka i WinUI Antigravity");
            AddExt(t, "HeroSubtitle", "Tradução em tempo real para 15 idiomas, HUD de cota e transparência Mica do Windows 11.", "Dịch giao diện 15 ngôn ngữ, HUD hạn mức và hiệu ứng trong suốt Mica Windows 11.", "Traduzione in 15 lingue, HUD quota modelli e trasparenza Mica di Windows 11.", "Terjemahan 15 bahasa waktu nyata, HUD kuota, dan efek transparan Mica Windows 11.", "15 dilde anlık arayüz çevirisi, kota HUD ve Windows 11 Mica şeffaflığı.", "Tłumaczenie na 15 języków na żywo, HUD limitów i przezroczystość Windows 11 Mica.");
            AddExt(t, "BadgeVerified", "Detectado", "Đã nhận diện", "Rilevato", "Terdeteksi", "Algılandı", "Wykryto");
            AddExt(t, "BadgePatched", "Patch ativo", "Đã cài bản vá", "Patch attiva", "Patch aktif", "Yama etkin", "Łatka aktywna");
            AddExt(t, "BadgeNotFound", "Não encontrado", "Không tìm thấy", "Non trovato", "Tidak ditemukan", "Bulunamadı", "Nie znaleziono");
            AddExt(t, "BadgeCheckPath", "Caminho inválido", "Đường dẫn không hợp lệ", "Percorso non valido", "Jalur tidak valid", "Geçersiz yol", "Nieprawidłowa ścieżka");
            AddExt(t, "PathLabel", "Pasta de instalação", "Thư mục cài đặt", "Cartella di installazione", "Direktori instalasi", "Kurulum dizini", "Katalog instalacji");
            AddExt(t, "BtnBrowse", "Procurar...", "Chọn...", "Sfoglia...", "Telusuri...", "Gözat...", "Przeglądaj...");
            AddExt(t, "BrowseDesc", "Selecione a pasta de instalação do Antigravity", "Chọn thư mục cài đặt Antigravity", "Seleziona la cartella di installazione di Antigravity", "Pilih folder instalasi Antigravity", "Antigravity kurulum klasörünü seçin", "Wybierz folder instalacji Antigravity");
            AddExt(t, "BackdropLabel", "Material translúcido da janela (Windows 11)", "Hiệu ứng trong suốt cửa sổ (Windows 11)", "Materiale traslucido finestra (Windows 11)", "Efek transparan jendela (Windows 11)", "Pencere Yarı Saydam Efekti (Windows 11)", "Półprzezroczystość okna (Windows 11)");
            AddExt(t, "BackdropMica", "Mica (Recomendado)", "Mica (Khuyên dùng)", "Mica (Consigliato)", "Mica (Disarankan)", "Mica (Önerilen)", "Mica (Zalecane)");
            AddExt(t, "BackdropMicaAlt", "Mica Alt", "Mica Alt", "Mica Alt", "Mica Alt", "Mica Alt", "Mica Alt");
            AddExt(t, "BackdropAcrylic", "Acrylic (Desfoque)", "Acrylic (Mờ kính)", "Acrylic (Sfocato)", "Acrylic (Kaca buram)", "Acrylic (Bulanık cam)", "Acrylic (Rozmycie)");
            AddExt(t, "BackdropOff", "Desligado (Opaco)", "Tắt (Mờ đục)", "Disattivo (Opaco)", "Mati (Solid)", "Kapalı (Opak)", "Wył. (Nieprzezroczyste)");
            AddExt(t, "Feature1", "Localização instantânea em 15 idiomas", "Dịch tức thì 15 ngôn ngữ không cần khởi động lại", "Traduzione istantanea in 15 lingue", "Terjemahan instan 15 bahasa", "15 dilde anında çeviri", "Natychmiastowe tłumaczenie na 15 języków");
            AddExt(t, "Feature2", "HUD de cota em tempo real e atualização em 1 clique", "HUD hạn mức thời gian thực & cập nhật 1 chạm", "HUD quota in tempo reale e aggiornamento rapido", "HUD kuota waktu nyata & pembaruan 1 klik", "Anlık kota HUD ve tek tıkla güncelleme", "HUD limitów na żywo i aktualizacja 1 kliknięciem");
            AddExt(t, "Feature3", "Fundo translúcido WinUI Mica / Acrylic", "Nền trong suốt WinUI Mica / Acrylic", "Sfondo traslucido WinUI Mica / Acrylic", "Latar belakang transparan WinUI Mica / Acrylic", "WinUI Mica / Acrylic yarı saydam arka plan", "Półprzezroczyste tło WinUI Mica / Acrylic");
            AddExt(t, "BtnReleaseNotes", "Notas da versão", "Ghi chú phát hành", "Note di rilascio", "Catatan rilis", "Sürüm notları", "Lista zmian");
            AddExt(t, "BtnClose", "Fechar", "Đóng", "Chiudi", "Tutup", "Kapat", "Zamknij");
            AddExt(t, "WhatsNewTitle", "Resumo das alterações", "Tóm tắt thay đổi", "Riepilogo novità", "Ringkasan perubahan", "Değişiklik özeti", "Podsumowanie zmian");
            AddExt(t, "BtnInstall", "Instalar / Atualizar", "Cài đặt / Cập nhật", "Installa / Aggiorna", "Pasang / Perbarui", "Kur / Güncelle", "Zainstaluj / Aktualizuj");
            AddExt(t, "BtnRestore", "Restaurar original", "Khôi phục bản gốc", "Ripristina originale", "Pulihkan asli", "Orijinale dön", "Przywróć oryginał");
            AddExt(t, "BtnBack", "Voltar", "Quay lại", "Indietro", "Kembali", "Geri", "Wstecz");
            AddExt(t, "RunInstallTitle", "Instalando patch", "Đang cài đặt bản vá", "Installazione patch", "Memasang patch", "Yama kuruluyor", "Instalowanie łatki");
            AddExt(t, "RunRestoreTitle", "Restaurando original", "Đang khôi phục bản gốc", "Ripristino originale", "Memulihkan versi asli", "Orijinal geri yükleniyor", "Przywracanie oryginału");
            AddExt(t, "LogTitle", "Registro de atividade", "Nhật ký hoạt động", "Registro attività", "Log aktivitas", "İşlem günlüğü", "Dziennik działań");
            AddExt(t, "PrepInstall", "Preparando instalação...", "Đang chuẩn bị cài đặt...", "Preparazione installazione...", "Menyiapkan pemasangan...", "Kurulum hazırlanıyor...", "Przygotowywanie instalacji...");
            AddExt(t, "PrepRestore", "Preparando restauração...", "Đang chuẩn bị khôi phục...", "Preparazione ripristino...", "Menyiapkan pemulihan...", "Geri yükleme hazırlanıyor...", "Przygotowywanie przywracania...");
            AddExt(t, "ProgKill", "Fechando processos do Antigravity...", "Đang đóng tiến trình Antigravity...", "Chiusura processi Antigravity...", "Menutup proses Antigravity...", "Antigravity işlemleri kapatılıyor...", "Zamykanie procesów Antigravity...");
            AddExt(t, "ProgDeploy", "Copiando módulos de idioma e WinUI...", "Đang triển khai mô-đun ngôn ngữ & WinUI...", "Copia moduli lingua e WinUI...", "Menyalin modul bahasa dan WinUI...", "Dil ve WinUI modülleri kopyalanıyor...", "Kopiowanie modułów językowych i WinUI...");
            AddExt(t, "ProgAsar", "Aplicando bootstrapper em app.asar...", "Đang áp dụng vào app.asar...", "Applicazione bootstrapper a app.asar...", "Menerapkan bootstrapper ke app.asar...", "app.asar önyükleyicisi uygulanıyor...", "Aktualizowanie pliku app.asar...");
            AddExt(t, "ProgClean", "Limpando cache do aplicativo...", "Đang làm mới bộ nhớ đệm...", "Pulizia cache applicazione...", "Membersihkan cache aplikasi...", "Uygulama önbelleği temizleniyor...", "Czyszczenie pamięci podręcznej...");
            AddExt(t, "ProgInstallDone", "Patch instalado. Reiniciando Antigravity...", "Đã cài xong. Đang khởi động lại...", "Patch installata. Riavvio...", "Patch terpasang. Memulai ulang...", "Yama kuruldu. Yeniden başlatılıyor...", "Zainstalowano. Ponowne uruchamianie...");
            AddExt(t, "ProgRestoreDone", "Original restaurado. Reiniciando...", "Đã khôi phục. Đang khởi động lại...", "Originale ripristinato. Riavvio...", "Versi asli dipulihkan. Memulai ulang...", "Orijinale dönüldü. Yeniden başlatılıyor...", "Przywrócono oryginał. Ponowne uruchamianie...");
            AddExt(t, "ErrStatus", "Não foi possível concluir a operação", "Không thể hoàn tất thao tác", "Impossibile completare l’operazione", "Operasi tidak dapat diselesaikan", "İşlem tamamlanamadı", "Nie udało się ukończyć operacji");
            AddExt(t, "ErrPrefix", "Erro: ", "Lỗi: ", "Errore: ", "Kesalahan: ", "Hata: ", "Błąd: ");
            AddExt(t, "ErrMissingResFmt", "Recurso interno não encontrado: {0}", "Không tìm thấy tài nguyên: {0}", "Risorsa interna mancante: {0}", "Sumber daya tidak ditemukan: {0}", "Gömülü kaynak bulunamadı: {0}", "Brak zasobu wewnętrznego: {0}");
            AddExt(t, "LogLaunching", "Iniciando Antigravity", "Đang khởi chạy Antigravity", "Avvio di Antigravity", "Menjalankan Antigravity", "Antigravity başlatılıyor", "Uruchamianie Antigravity");

            return t;
        }

        public static string Get(string lang, string key)
        {
            if (!string.IsNullOrEmpty(lang) && Tables.TryGetValue(lang, out var dict) && dict.TryGetValue(key, out string val))
                return val;
            if (Tables.TryGetValue("en", out var enDict) && enDict.TryGetValue(key, out string enVal))
                return enVal;
            return key;
        }

        private static string GetChangelogSummaryName(string lang)
        {
            switch (lang)
            {
                case "ko": return "한국어";
                case "ja": return "日本語";
                case "zh-CN": return "简体中文";
                case "zh-TW": return "繁體中文";
                case "es": return "Español";
                case "fr": return "Français";
                case "de": return "Deutsch";
                case "ru": return "Русский";
                case "pt-BR": return "Português (Brasil)";
                case "vi": return "Tiếng Việt";
                case "it": return "Italiano";
                case "id": return "Bahasa Indonesia";
                case "tr": return "Türkçe";
                case "pl": return "Polski";
                default: return "";
            }
        }

        public static List<string> StripMarkdownBullets(string raw)
        {
            var lines = new List<string>();
            foreach (string rawLine in (raw ?? "").Split('\n'))
            {
                string l = rawLine.Trim();
                if (l.StartsWith("- "))
                {
                    string clean = System.Text.RegularExpressions.Regex.Replace(l.Substring(2), @"\*\*([^*]+)\*\*", "$1");
                    clean = clean.Replace("`", "");
                    lines.Add(clean);
                }
            }
            return lines;
        }

        public static Dictionary<string, List<string>> ParseLatestChangelogMarkdown(string md)
        {
            var result = new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);
            if (string.IsNullOrEmpty(md)) return result;

            var firstVer = System.Text.RegularExpressions.Regex.Match(md, @"(?m)^## \[[^\]]+\]");
            if (!firstVer.Success) return result;

            var nextVer = System.Text.RegularExpressions.Regex.Match(md.Substring(firstVer.Index + firstVer.Length), @"(?m)^## \[");
            string sec = nextVer.Success
                ? md.Substring(firstVer.Index, firstVer.Length + nextVer.Index)
                : md.Substring(firstVer.Index);

            string enPart = System.Text.RegularExpressions.Regex.Replace(sec, @"<details>[\s\S]*?</details>", "", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
            var enBullets = StripMarkdownBullets(enPart);
            if (enBullets.Count > 0) result["en"] = enBullets;

            foreach (string lang in SupportedLanguages)
            {
                if (lang == "en") continue;
                string summaryName = GetChangelogSummaryName(lang);
                if (string.IsNullOrEmpty(summaryName)) continue;
                var det = System.Text.RegularExpressions.Regex.Match(
                    sec,
                    @"<details>\s*<summary>\s*" + System.Text.RegularExpressions.Regex.Escape(summaryName) + @"\s*</summary>([\s\S]*?)</details>",
                    System.Text.RegularExpressions.RegexOptions.IgnoreCase
                );
                if (det.Success)
                {
                    var bullets = StripMarkdownBullets(det.Groups[1].Value);
                    if (bullets.Count > 0) result[lang] = bullets;
                }
            }
            return result;
        }
    }
}
