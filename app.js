(function () {
  'use strict';

  var MAX_LENGTH = 1000;
  var DEBOUNCE_MS = 150;
  var SAMPLE_QR_TEXT = 'https://generador-qr.local';
  var ALLOWED_STYLES = ['clasico', 'puntos', 'redondeado'];
  var ALLOWED_ICONS = ['ninguno', 'dino', 'instagram', 'enlace'];
  var ALLOWED_COLORS = ['#111827', '#C2410C', '#1E3A8A'];
  var ALLOWED_CATEGORIES = [
    'Consulta general',
    'Reportar un problema',
    'Sugerencia de mejora',
    'Publicidad'
  ];

  // Configura aquí tu endpoint gratuito de Web3Forms o Formspree cuando publiques la web
  var CONTACT_ENDPOINT = '';

  var QR_CDN_URLS = [
    'https://cdn.jsdelivr.net/npm/qr-code-styling@1.5.0/lib/qr-code-styling.js',
    'https://unpkg.com/qr-code-styling@1.5.0/lib/qr-code-styling.js'
  ];

  var STYLE_MAP = {
    clasico: {
      dotsType: 'square',
      cornersSquareType: 'square',
      cornersDotType: 'square'
    },
    puntos: {
      dotsType: 'dots',
      cornersSquareType: 'dot',
      cornersDotType: 'dot'
    },
    redondeado: {
      dotsType: 'rounded',
      cornersSquareType: 'extra-rounded',
      cornersDotType: 'dot'
    }
  };

  var state = {
    text: '',
    style: 'clasico',
    icon: 'ninguno',
    color: '#111827',
    libLoading: false,
    libFailed: false
  };

  var qrInstance = null;
  var libPromise = null;
  var debounceTimer = null;

  // Referencias DOM
  var qrInput = document.getElementById('qr-input');
  var btnPaste = document.getElementById('btn-paste');
  var btnClear = document.getElementById('btn-clear');
  var inputTypeBadge = document.getElementById('input-type-badge');
  var charCounter = document.getElementById('char-counter');
  var inputFeedback = document.getElementById('input-feedback');

  var styleButtons = document.querySelectorAll('[data-style]');
  var iconButtons = document.querySelectorAll('[data-icon]');
  var colorButtons = document.querySelectorAll('[data-color]');

  var qrStage = document.querySelector('.qr-stage');
  var qrMount = document.getElementById('qr-canvas-mount');
  var qrLoader = document.getElementById('qr-loader');
  var qrErrorBox = document.getElementById('qr-error-box');
  var qrErrorText = document.getElementById('qr-error-text');
  var btnRetryLib = document.getElementById('btn-retry-lib');

  var previewStatusBadge = document.getElementById('preview-status-badge');
  var eccLabel = document.getElementById('ecc-label');
  var btnDownloadPng = document.getElementById('btn-download-png');
  var btnDownloadSvg = document.getElementById('btn-download-svg');
  var btnCopyImage = document.getElementById('btn-copy-image');
  var exportFeedback = document.getElementById('export-feedback');

  var contactForm = document.getElementById('contact-form');
  var btnContactSubmit = document.getElementById('btn-contact-submit');
  var contactFeedback = document.getElementById('contact-feedback');
  var currentYearEl = document.getElementById('current-year');

  function sanitizeStyle(value) {
    return ALLOWED_STYLES.indexOf(value) !== -1 ? value : 'clasico';
  }

  function sanitizeIcon(value) {
    return ALLOWED_ICONS.indexOf(value) !== -1 ? value : 'ninguno';
  }

  function sanitizeColor(value) {
    return ALLOWED_COLORS.indexOf(value) !== -1 ? value : '#111827';
  }

  function clampText(value) {
    if (typeof value !== 'string') {
      return '';
    }
    return value.slice(0, MAX_LENGTH);
  }

  function savePreferences() {
    try {
      window.localStorage.setItem('qr_pref_style', state.style);
      window.localStorage.setItem('qr_pref_color', state.color);
    } catch (_err) {
      // Ignorar si localStorage no está disponible o está bloqueado
    }
  }

  function loadPreferences() {
    try {
      var savedStyle = window.localStorage.getItem('qr_pref_style');
      var savedColor = window.localStorage.getItem('qr_pref_color');
      if (savedStyle) {
        state.style = sanitizeStyle(savedStyle);
      }
      if (savedColor) {
        state.color = sanitizeColor(savedColor);
      }
    } catch (_err) {
      // Ignorar errores de acceso a localStorage
    }

    try {
      var params = new URLSearchParams(window.location.search);
      var queryText = params.get('text') || params.get('url');
      if (queryText) {
        state.text = clampText(queryText);
      }
    } catch (_err) {
      // Ignorar si URLSearchParams falla
    }
  }

  function detectContentType(rawText) {
    var trimmed = rawText.trim();
    if (!trimmed) {
      return 'empty';
    }
    if (/\s/.test(trimmed)) {
      return 'text';
    }
    if (/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(trimmed)) {
      return 'url';
    }
    if (/^(www\.)?[a-z0-9-]+(\.[a-z]{2,})+(\/[^\s]*)?$/i.test(trimmed)) {
      return 'url';
    }
    try {
      var parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return 'url';
      }
    } catch (_err) {
      // No es una URL absoluta válida
    }
    return 'text';
  }

  function buildCenterIconDataUri(iconName, colorHex) {
    var safeIcon = sanitizeIcon(iconName);
    var safeColor = sanitizeColor(colorHex);
    if (safeIcon === 'ninguno') {
      return undefined;
    }

    var iconGraphic = '';
    if (safeIcon === 'dino') {
      iconGraphic =
        '<g fill="' + safeColor + '">' +
        '<path d="M62 24h34v22h-9v8h9v8H72v14h8v8h-8v18h-9V88h-9v14h-9V79h-9v-9h-9V56h9v9h14V43h12V24zm10 8v5h5v-5h-5z"/>' +
        '</g>';
    } else if (safeIcon === 'instagram') {
      iconGraphic =
        '<g fill="none" stroke="' + safeColor + '" stroke-width="7">' +
        '<rect x="28" y="28" width="72" height="72" rx="20"/>' +
        '<circle cx="64" cy="64" r="16"/>' +
        '</g>' +
        '<circle cx="85" cy="43" r="5" fill="' + safeColor + '"/>';
    } else if (safeIcon === 'enlace') {
      iconGraphic =
        '<g fill="none" stroke="' + safeColor + '" stroke-width="8" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M56 71a18 18 0 0027 2l10-10a18 18 0 00-25-25l-6 6"/>' +
        '<path d="M72 57a18 18 0 00-27-2L35 65a18 18 0 0025 25l6-6"/>' +
        '</g>';
    }

    var svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">' +
      '<rect x="4" y="4" width="120" height="120" rx="26" fill="#FFFFFF" stroke="#F3E8D8" stroke-width="4"/>' +
      iconGraphic +
      '</svg>';

    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function buildQrOptions(sizePx, marginPx, renderType) {
    var safeStyle = sanitizeStyle(state.style);
    var safeIcon = sanitizeIcon(state.icon);
    var safeColor = sanitizeColor(state.color);
    var styleConfig = STYLE_MAP[safeStyle];
    var trimmed = state.text.trim();
    var qrData = trimmed || SAMPLE_QR_TEXT;
    var hasIcon = safeIcon !== 'ninguno';

    return {
      width: sizePx,
      height: sizePx,
      type: renderType,
      data: qrData,
      margin: marginPx,
      image: buildCenterIconDataUri(safeIcon, safeColor),
      qrOptions: {
        typeNumber: 0,
        mode: 'Byte',
        errorCorrectionLevel: hasIcon ? 'H' : 'M'
      },
      imageOptions: {
        hideBackgroundDots: true,
        imageSize: 0.34,
        margin: Math.max(4, Math.round(sizePx * 0.02))
      },
      dotsOptions: {
        color: safeColor,
        type: styleConfig.dotsType
      },
      cornersSquareOptions: {
        color: safeColor,
        type: styleConfig.cornersSquareType
      },
      cornersDotOptions: {
        color: safeColor,
        type: styleConfig.cornersDotType
      },
      backgroundOptions: {
        color: '#FFFFFF'
      }
    };
  }

  function loadScript(url) {
    return new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = url;
      script.async = true;
      script.onload = function () {
        if (typeof window.QRCodeStyling === 'function') {
          resolve(window.QRCodeStyling);
        } else {
          reject(new Error('QRCodeStyling no quedó disponible tras cargar el script.'));
        }
      };
      script.onerror = function () {
        script.remove();
        reject(new Error('Error al cargar script desde ' + url));
      };
      document.head.appendChild(script);
    });
  }

  function ensureQrLibrary() {
    if (typeof window.QRCodeStyling === 'function') {
      return Promise.resolve(window.QRCodeStyling);
    }
    if (libPromise) {
      return libPromise;
    }

    state.libLoading = true;
    state.libFailed = false;
    updateLoadingUi();

    libPromise = loadScript(QR_CDN_URLS[0])
      .catch(function () {
        return loadScript(QR_CDN_URLS[1]);
      })
      .then(function (lib) {
        state.libLoading = false;
        state.libFailed = false;
        updateLoadingUi();
        return lib;
      })
      .catch(function (err) {
        state.libLoading = false;
        state.libFailed = true;
        libPromise = null;
        updateLoadingUi();
        throw err;
      });

    return libPromise;
  }

  function updateLoadingUi() {
    qrLoader.hidden = !state.libLoading;
    qrErrorBox.hidden = !state.libFailed;
    if (state.libFailed) {
      qrErrorText.textContent =
        'No se pudo cargar el motor de códigos QR. Verifica tu conexión a internet e inténtalo nuevamente.';
    }
  }

  function updateControlsUi() {
    var length = state.text.length;
    charCounter.textContent = length + ' / ' + MAX_LENGTH;
    charCounter.classList.toggle('is-near-limit', length >= MAX_LENGTH - 80);
    btnClear.hidden = length === 0;

    var detected = detectContentType(state.text);
    inputTypeBadge.classList.remove('type-badge-url', 'type-badge-text');

    if (detected === 'url') {
      inputTypeBadge.textContent = 'Detectado: Enlace (URL)';
      inputTypeBadge.classList.add('type-badge-url');
      previewStatusBadge.textContent = 'Enlace listo';
    } else if (detected === 'text') {
      inputTypeBadge.textContent = 'Detectado: Texto plano';
      inputTypeBadge.classList.add('type-badge-text');
      previewStatusBadge.textContent = 'Texto listo';
    } else {
      inputTypeBadge.textContent = 'Listo para escribir';
      previewStatusBadge.textContent = 'Ejemplo listo';
    }

    var isSample = detected === 'empty';
    qrStage.classList.toggle('is-sample', isSample);

    var hasIcon = sanitizeIcon(state.icon) !== 'ninguno';
    eccLabel.textContent = hasIcon ? 'Alta (H)' : 'Media (M)';

    styleButtons.forEach(function (btn) {
      var selected = btn.getAttribute('data-style') === state.style;
      btn.classList.toggle('is-selected', selected);
      btn.setAttribute('aria-checked', selected ? 'true' : 'false');
    });

    iconButtons.forEach(function (btn) {
      var selected = btn.getAttribute('data-icon') === state.icon;
      btn.classList.toggle('is-selected', selected);
      btn.setAttribute('aria-checked', selected ? 'true' : 'false');
    });

    colorButtons.forEach(function (btn) {
      var selected = btn.getAttribute('data-color') === state.color;
      btn.classList.toggle('is-selected', selected);
      btn.setAttribute('aria-checked', selected ? 'true' : 'false');
    });
  }

  function clearNodeChildren(node) {
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function renderPreview() {
    ensureQrLibrary()
      .then(function (QRCodeStylingClass) {
        var options = buildQrOptions(240, 12, 'svg');
        if (!qrInstance) {
          qrInstance = new QRCodeStylingClass(options);
          clearNodeChildren(qrMount);
          qrInstance.append(qrMount);
        } else {
          qrInstance.update(options);
        }
      })
      .catch(function () {
        // El estado de error ya se muestra en #qr-error-box
      });
  }

  function scheduleRender() {
    if (debounceTimer) {
      window.clearTimeout(debounceTimer);
    }
    debounceTimer = window.setTimeout(function () {
      renderPreview();
    }, DEBOUNCE_MS);
  }

  function setExportMessage(message) {
    exportFeedback.textContent = message;
  }

  function setInputMessage(message) {
    inputFeedback.textContent = message;
  }

  function ensureHasUserInput() {
    if (!state.text.trim()) {
      setExportMessage('Escribe o pega un enlace o texto primero para exportar tu código QR.');
      qrInput.focus();
      return false;
    }
    return true;
  }

  function triggerBlobDownload(blob, filename) {
    var objectUrl = URL.createObjectURL(blob);
    var anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    window.setTimeout(function () {
      URL.revokeObjectURL(objectUrl);
    }, 1000);
  }

  function handleExport(format) {
    if (!ensureHasUserInput()) {
      return;
    }

    setExportMessage('Generando archivo...');
    ensureQrLibrary()
      .then(function (QRCodeStylingClass) {
        var renderType = format === 'svg' ? 'svg' : 'canvas';
        var exportQr = new QRCodeStylingClass(buildQrOptions(1024, 48, renderType));
        return exportQr.getRawData(format);
      })
      .then(function (blob) {
        if (!blob) {
          throw new Error('No se generó contenido descargable.');
        }
        var ext = format === 'svg' ? 'svg' : 'png';
        triggerBlobDownload(blob, 'codigo-qr.' + ext);
        setExportMessage(
          format === 'svg'
            ? 'Código QR SVG descargado correctamente.'
            : 'Código QR PNG (1024×1024 px) descargado correctamente.'
        );
      })
      .catch(function () {
        setExportMessage('No se pudo exportar el código QR. Revisa el texto o inténtalo de nuevo.');
      });
  }

  function handleCopyImage() {
    if (!ensureHasUserInput()) {
      return;
    }

    if (
      !navigator.clipboard ||
      typeof navigator.clipboard.write !== 'function' ||
      typeof window.ClipboardItem !== 'function'
    ) {
      setExportMessage('Tu navegador no permite copiar imágenes directamente. Usa «Descargar PNG».');
      return;
    }

    setExportMessage('Copiando imagen...');
    ensureQrLibrary()
      .then(function (QRCodeStylingClass) {
        var copyQr = new QRCodeStylingClass(buildQrOptions(1024, 48, 'canvas'));
        return copyQr.getRawData('png');
      })
      .then(function (blob) {
        if (!blob) {
          throw new Error('No se pudo obtener la imagen PNG.');
        }
        var item = new window.ClipboardItem({ 'image/png': blob });
        return navigator.clipboard.write([item]);
      })
      .then(function () {
        setExportMessage('Imagen QR copiada al portapapeles.');
      })
      .catch(function () {
        setExportMessage('No se pudo copiar al portapapeles. Usa «Descargar PNG» como alternativa.');
      });
  }

  function handlePasteClick() {
    setInputMessage('');
    if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
      setInputMessage('Tu navegador bloquea la lectura automática. Pega con Ctrl+V / Cmd+V en el campo.');
      qrInput.focus();
      return;
    }

    navigator.clipboard
      .readText()
      .then(function (clipText) {
        if (!clipText) {
          setInputMessage('El portapapeles está vacío.');
          return;
        }
        var clamped = clampText(clipText);
        if (clipText.length > MAX_LENGTH) {
          setInputMessage('Texto recortado al límite seguro de ' + MAX_LENGTH + ' caracteres.');
        }
        state.text = clamped;
        qrInput.value = clamped;
        updateControlsUi();
        setExportMessage('');
        renderPreview();
      })
      .catch(function () {
        setInputMessage('Permiso de portapapeles denegado. Pega directamente con Ctrl+V / Cmd+V.');
        qrInput.focus();
      });
  }

  function handleClearClick() {
    state.text = '';
    qrInput.value = '';
    setInputMessage('');
    setExportMessage('');
    updateControlsUi();
    renderPreview();
    qrInput.focus();
  }

  function setupModals() {
    var openButtons = document.querySelectorAll('[data-modal]');
    var closeButtons = document.querySelectorAll('[data-close-modal]');

    openButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var modalId = btn.getAttribute('data-modal');
        var modal = document.getElementById(modalId);
        if (!modal) {
          return;
        }
        if (typeof modal.showModal === 'function') {
          modal.showModal();
        } else {
          modal.setAttribute('open', 'open');
        }
      });
    });

    closeButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var modalId = btn.getAttribute('data-close-modal');
        var modal = document.getElementById(modalId);
        if (!modal) {
          return;
        }
        if (typeof modal.close === 'function') {
          modal.close();
        } else {
          modal.removeAttribute('open');
        }
      });
    });

    document.querySelectorAll('.legal-modal').forEach(function (modal) {
      modal.addEventListener('click', function (event) {
        if (event.target === modal && typeof modal.close === 'function') {
          modal.close();
        }
      });
    });
  }

  function setupContactForm() {
    if (!contactForm) {
      return;
    }

    contactForm.addEventListener('submit', function (event) {
      event.preventDefault();
      contactFeedback.classList.remove('is-success', 'is-error');

      var nameEl = document.getElementById('contact-name');
      var emailEl = document.getElementById('contact-email');
      var categoryEl = document.getElementById('contact-category');
      var messageEl = document.getElementById('contact-message');

      var name = nameEl.value.trim();
      var email = emailEl.value.trim();
      var category = categoryEl.value;
      var message = messageEl.value.trim();

      if (name.length < 2) {
        contactFeedback.textContent = 'Por favor escribe tu nombre.';
        contactFeedback.classList.add('is-error');
        nameEl.focus();
        return;
      }

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        contactFeedback.textContent = 'Introduce un correo electrónico válido para poder responderte.';
        contactFeedback.classList.add('is-error');
        emailEl.focus();
        return;
      }

      if (ALLOWED_CATEGORIES.indexOf(category) === -1) {
        contactFeedback.textContent = 'Selecciona una categoría válida.';
        contactFeedback.classList.add('is-error');
        categoryEl.focus();
        return;
      }

      if (message.length < 10) {
        contactFeedback.textContent = 'Escribe un mensaje de al menos 10 caracteres.';
        contactFeedback.classList.add('is-error');
        messageEl.focus();
        return;
      }

      if (!CONTACT_ENDPOINT) {
        contactFeedback.textContent =
          'Mensaje validado correctamente. Configura CONTACT_ENDPOINT en app.js (Web3Forms o Formspree) para activar el envío en producción.';
        contactFeedback.classList.add('is-success');
        contactForm.reset();
        return;
      }

      btnContactSubmit.disabled = true;
      contactFeedback.textContent = 'Enviando mensaje...';

      fetch(CONTACT_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify({
          name: name,
          email: email,
          category: category,
          message: message
        })
      })
        .then(function (response) {
          if (!response.ok) {
            throw new Error('Error HTTP ' + response.status);
          }
          contactFeedback.textContent = '¡Gracias! Tu mensaje ha sido enviado correctamente.';
          contactFeedback.classList.add('is-success');
          contactForm.reset();
        })
        .catch(function () {
          contactFeedback.textContent = 'No se pudo enviar el mensaje en este momento. Intenta más tarde.';
          contactFeedback.classList.add('is-error');
        })
        .finally(function () {
          btnContactSubmit.disabled = false;
        });
    });
  }

  function bindEvents() {
    qrInput.addEventListener('input', function () {
      var raw = qrInput.value;
      if (raw.length > MAX_LENGTH) {
        raw = clampText(raw);
        qrInput.value = raw;
        setInputMessage('Se alcanzó el límite máximo de ' + MAX_LENGTH + ' caracteres.');
      } else {
        setInputMessage('');
      }
      state.text = raw;
      setExportMessage('');
      updateControlsUi();
      scheduleRender();
    });

    btnPaste.addEventListener('click', handlePasteClick);
    btnClear.addEventListener('click', handleClearClick);

    styleButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.style = sanitizeStyle(btn.getAttribute('data-style'));
        savePreferences();
        updateControlsUi();
        setExportMessage('');
        renderPreview();
      });
    });

    iconButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.icon = sanitizeIcon(btn.getAttribute('data-icon'));
        updateControlsUi();
        setExportMessage('');
        renderPreview();
      });
    });

    colorButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.color = sanitizeColor(btn.getAttribute('data-color'));
        savePreferences();
        updateControlsUi();
        setExportMessage('');
        renderPreview();
      });
    });

    btnDownloadPng.addEventListener('click', function () {
      handleExport('png');
    });

    btnDownloadSvg.addEventListener('click', function () {
      handleExport('svg');
    });

    btnCopyImage.addEventListener('click', handleCopyImage);

    btnRetryLib.addEventListener('click', function () {
      renderPreview();
    });
  }

  function init() {
    loadPreferences();
    if (state.text) {
      qrInput.value = state.text;
    }
    if (currentYearEl) {
      currentYearEl.textContent = String(new Date().getFullYear());
    }
    updateControlsUi();
    bindEvents();
    setupModals();
    setupContactForm();
    renderPreview();
  }

  init();
})();
