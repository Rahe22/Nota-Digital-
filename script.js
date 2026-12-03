/* ═══════════════════════════════════════════════════════
   NOTA DE REMISIÓN — Lógica Completa (Bloque A + Bloque B + Tarjeta + Autorrelleno + Abonos + Reportes)
   ═══════════════════════════════════════════════════════ */

const KEYS = {
  NOTAS: 'nota_remision_historial_v1',
  BORRADOR: 'nota_remision_borrador_v1',
  CATALOGO: 'nota_remision_catalogo_v1',
  CLIENTES: 'nota_remision_clientes_v1',
  GASTOS: 'nota_remision_gastos_v1',
  CONFIG: 'nota_remision_config_v1',
};

let estado = {
  notaId: null,
  numero: 1,
  cobrada: false,
  cancelada: false,
  ivaActivo: false,
  facturada: false,
  metodoPago: 'efectivo',
  productos: [],
  abonos: [],
  gastoCategoria: '⛽ Combustible',
  vistaActual: 'historial',
  tabReporteActual: 'corte',
  fechaCorte: '',
  escanerInstancia: null,
  escanerActivo: false,
  escanerConteo: 0,
  codigoPendienteConfirm: null,
  ultimoCodigoLeido: '',
  ultimoTiempoLeido: 0,
};

/* ─── UTILIDADES ─── */
function hoyISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function sumarDiasISO(fechaISO, delta) {
  const partes = (fechaISO || hoyISO()).split('-');
  const d = new Date(parseInt(partes[0], 10), parseInt(partes[1], 10) - 1, parseInt(partes[2], 10));
  d.setDate(d.getDate() + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatoMoneda(num) {
  const n = parseFloat(num) || 0;
  return '$' + n.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatoFolio(num) {
  return String(num || 1).padStart(4, '0');
}

function nombreMetodoPago(metodo) {
  if (metodo === 'transferencia') return 'Transferencia';
  if (metodo === 'tarjeta') return 'Tarjeta';
  return 'Efectivo';
}

function generarId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function leerStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
}

function guardarStorage(key, valor) {
  try {
    localStorage.setItem(key, JSON.stringify(valor));
  } catch (e) {
    mostrarToast('⚠️ Memoria llena en el navegador');
  }
}

function mostrarToast(msg) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.remove('show'), 2600);
}

function escaparHTML(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* ─── INICIALIZACIÓN ─── */
document.addEventListener('DOMContentLoaded', () => {
  estado.fechaCorte = hoyISO();
  aplicarConfigVisual();
  inicializarEventos();
  cargarBorradorOInicializar();
  actualizarBadgesPendientes();
});

function aplicarConfigVisual() {
  const cfg = leerStorage(KEYS.CONFIG, { nombre: '', mensaje: 'Gracias por su compra.', folioInicial: 1, logoUrl: '' });
  const logoImg = document.getElementById('logoImg');
  const logoPlaceholder = document.getElementById('logoPlaceholder');

  if (cfg.logoUrl && cfg.logoUrl.trim()) {
    logoImg.src = cfg.logoUrl.trim();
    logoImg.style.display = 'block';
    logoPlaceholder.style.display = 'none';
  } else if (cfg.nombre && cfg.nombre.trim()) {
    logoImg.style.display = 'none';
    logoPlaceholder.style.display = 'flex';
    logoPlaceholder.innerHTML = `
      <span class="logo-icon">🏢</span>
      <span class="logo-placeholder-text" style="font-size:14px;color:#2B3A8F">${escaparHTML(cfg.nombre)}</span>
      <span class="logo-hint">Editar en ☰ → Configuración</span>
    `;
  } else {
    logoImg.style.display = 'none';
    logoPlaceholder.style.display = 'flex';
  }
}

function siguienteFolioDisponible() {
  const cfg = leerStorage(KEYS.CONFIG, { folioInicial: 1 });
  const historial = leerStorage(KEYS.NOTAS, []);
  const maxHist = historial.reduce((max, n) => Math.max(max, parseInt(n.numero, 10) || 0), 0);
  return Math.max(parseInt(cfg.folioInicial, 10) || 1, maxHist + 1);
}

function cargarBorradorOInicializar() {
  const borrador = leerStorage(KEYS.BORRADOR, null);
  if (borrador && !borrador.cobrada && !borrador.cancelada) {
    cargarNotaEnEditor(borrador);
  } else {
    accionNuevaNota(true);
  }
}

function accionNuevaNota(silencioso = false) {
  estado.notaId = generarId();
  estado.numero = siguienteFolioDisponible();
  estado.cobrada = false;
  estado.cancelada = false;
  estado.ivaActivo = false;
  estado.facturada = false;
  estado.metodoPago = 'efectivo';
  estado.abonos = [];
  estado.productos = [{ id: generarId(), codigo: '', nombre: '', cantidad: 1, precioUnitario: '' }];

  document.getElementById('clienteNombre').value = '';
  document.getElementById('clienteTelefono').value = '';
  document.getElementById('clienteVendedor').value = '';
  document.getElementById('clienteDireccion').value = '';
  document.getElementById('clienteEmail').value = '';
  document.getElementById('clienteFecha').value = hoyISO();
  document.getElementById('ivaToggle').checked = false;
  document.getElementById('fiscalRFC').value = '';
  document.getElementById('fiscalCP').value = '';
  document.getElementById('fiscalRegimen').value = '';
  document.getElementById('facturadaToggle').checked = false;
  document.getElementById('anticipoInput').value = '';
  document.getElementById('observaciones').value = '';

  actualizarUIEstadoNota();
  renderProductos();
  recalcularTotales();
  guardarBorrador();
  if (!silencioso) mostrarToast('📝 Nueva nota lista');
}

function cargarNotaEnEditor(nota) {
  estado.notaId = nota.id || generarId();
  estado.numero = nota.numero || siguienteFolioDisponible();
  estado.cobrada = !!nota.cobrada;
  estado.cancelada = !!nota.cancelada;
  estado.ivaActivo = !!nota.ivaActivo;
  estado.facturada = !!nota.facturada;
  estado.metodoPago = nota.metodoPago || 'efectivo';
  estado.abonos = Array.isArray(nota.abonos) ? nota.abonos : [];
  estado.productos = Array.isArray(nota.productos) && nota.productos.length
    ? nota.productos.map(p => ({ ...p }))
    : [{ id: generarId(), codigo: '', nombre: '', cantidad: 1, precioUnitario: '' }];

  const c = nota.cliente || {};
  document.getElementById('clienteNombre').value = c.nombre || '';
  document.getElementById('clienteTelefono').value = c.telefono || '';
  document.getElementById('clienteVendedor').value = c.vendedor || '';
  document.getElementById('clienteDireccion').value = c.direccion || '';
  document.getElementById('clienteEmail').value = c.email || '';
  document.getElementById('clienteFecha').value = c.fecha || hoyISO();

  document.getElementById('ivaToggle').checked = estado.ivaActivo;
  const f = nota.datosFactura || {};
  document.getElementById('fiscalRFC').value = f.rfc || '';
  document.getElementById('fiscalCP').value = f.cp || '';
  document.getElementById('fiscalRegimen').value = f.regimen || '';
  document.getElementById('facturadaToggle').checked = estado.facturada;

  document.getElementById('anticipoInput').value = nota.anticipo || '';
  document.getElementById('observaciones').value = nota.observaciones || '';

  actualizarUIEstadoNota();
  renderProductos();
  recalcularTotales();
}

function actualizarUIEstadoNota() {
  document.getElementById('notaNumBadge').textContent = 'No. ' + formatoFolio(estado.numero);

  const badgeCobrada = document.getElementById('cobradaBadge');
  const bannerCobrada = document.getElementById('cobradaBanner');
  const bloqueada = estado.cobrada || estado.cancelada;

  if (estado.cancelada) {
    badgeCobrada.textContent = '✕ CANCELADA';
    badgeCobrada.style.background = '#e74c3c';
    badgeCobrada.style.display = 'inline-block';
    bannerCobrada.style.display = 'block';
    bannerCobrada.querySelector('.cobrada-banner-title').textContent = 'Nota cancelada · Solo lectura';
    bannerCobrada.querySelector('.cobrada-banner-sub').textContent = 'Esta nota fue cancelada y su stock fue devuelto al inventario.';
  } else if (estado.cobrada) {
    badgeCobrada.textContent = '✓ COBRADA';
    badgeCobrada.style.background = '#27ae60';
    badgeCobrada.style.display = 'inline-block';
    bannerCobrada.style.display = 'block';
    bannerCobrada.querySelector('.cobrada-banner-title').textContent = 'Nota cobrada · Solo lectura';
    bannerCobrada.querySelector('.cobrada-banner-sub').textContent = 'Esta nota ya fue cobrada y no puede modificarse.';
  } else {
    badgeCobrada.style.display = 'none';
    bannerCobrada.style.display = 'none';
  }

  const idsInputs = [
    'clienteNombre', 'clienteTelefono', 'clienteVendedor', 'clienteDireccion',
    'clienteEmail', 'clienteFecha', 'ivaToggle', 'fiscalRFC', 'fiscalCP',
    'fiscalRegimen', 'facturadaToggle', 'anticipoInput', 'observaciones'
  ];
  idsInputs.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.disabled = bloqueada;
  });

  document.getElementById('btnAgregarFila').style.display = bloqueada ? 'none' : 'block';
  document.getElementById('btnGuardarPendiente').style.display = bloqueada ? 'none' : 'block';
  document.getElementById('btnCobrar').textContent = bloqueada ? '🖨️ REIMPRIMIR TICKET' : '🖨️ COBRAR E IMPRIMIR';

  document.getElementById('btnEfectivo').classList.toggle('active', estado.metodoPago === 'efectivo');
  document.getElementById('btnTransferencia').classList.toggle('active', estado.metodoPago === 'transferencia');
  const btnTarjeta = document.getElementById('btnTarjeta');
  if (btnTarjeta) btnTarjeta.classList.toggle('active', estado.metodoPago === 'tarjeta');

  document.getElementById('fiscalContainer').style.display = estado.ivaActivo ? 'block' : 'none';
  document.getElementById('ivaLabel').textContent = estado.ivaActivo ? 'I.V.A. (16% activo)' : 'I.V.A. (desactivado)';
  document.getElementById('totalIva').style.color = estado.ivaActivo ? '#2B3A8F' : '#aaa';
  document.getElementById('facturadaCheck').textContent = estado.facturada ? '✓' : '○';
}

/* ─── PRODUCTOS EN LA NOTA (CON AUTORRELLENO Y ETIQUETAS CLARAS) ─── */
function renderProductos() {
  const cont = document.getElementById('productosContainer');
  const bloqueada = estado.cobrada || estado.cancelada;

  cont.innerHTML = estado.productos.map((p, idx) => {
    const cant = parseFloat(p.cantidad) || 0;
    const pu = parseFloat(p.precioUnitario) || 0;
    const imp = cant * pu;
    return `
      <div class="producto-item" data-idx="${idx}">
        <div class="producto-desc-row">
          <input type="text" class="producto-nombre-input" placeholder="Descripción del producto o servicio..."
            value="${escaparHTML(p.nombre)}" ${bloqueada ? 'disabled' : ''}
            oninput="actualizarProducto(${idx}, 'nombre', this.value)"
            onfocus="mostrarSugerenciasProducto(${idx}, this.value)" />
          ${bloqueada ? '' : `<button type="button" class="btn-eliminar-fila" onclick="eliminarProducto(${idx})" title="Quitar">✕</button>`}
        </div>
        <div class="sugerencias-wrapper" id="sug_${idx}" style="display:none"></div>
        <div class="producto-nums-row" style="align-items:flex-end;gap:8px">
          <div style="display:flex;flex-direction:column;gap:2px;width:64px">
            <span style="font-size:9px;font-weight:700;color:#777;text-align:center;letter-spacing:0.5px">CANT.</span>
            <input type="number" inputmode="decimal" class="producto-num-input" style="width:100%;text-align:center"
              placeholder="1" value="${p.cantidad}" min="0" step="any" ${bloqueada ? 'disabled' : ''}
              oninput="actualizarProducto(${idx}, 'cantidad', this.value)" />
          </div>
          <div style="display:flex;flex-direction:column;gap:2px;width:96px">
            <span style="font-size:9px;font-weight:700;color:#777;text-align:right;letter-spacing:0.5px">P. UNIT. ($)</span>
            <input type="number" inputmode="decimal" class="producto-num-input" style="width:100%;text-align:right"
              placeholder="0.00" value="${p.precioUnitario}" min="0" step="any" ${bloqueada ? 'disabled' : ''}
              oninput="actualizarProducto(${idx}, 'precioUnitario', this.value)" />
          </div>
          <div style="flex:1;display:flex;flex-direction:column;gap:2px;text-align:right">
            <span style="font-size:9px;font-weight:700;color:#777;letter-spacing:0.5px">IMPORTE</span>
            <div class="producto-importe" id="imp_${idx}" style="padding:7px 0">${formatoMoneda(imp)}</div>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function mostrarSugerenciasProducto(idx, texto) {
  const box = document.getElementById(`sug_${idx}`);
  if (!box) return;
  const q = (texto || '').trim().toLowerCase();
  if (!q) {
    box.style.display = 'none';
    box.innerHTML = '';
    return;
  }

  const catalogo = leerStorage(KEYS.CATALOGO, []);
  const matches = catalogo.filter(c =>
    (c.nombre || '').toLowerCase().includes(q) ||
    (c.codigo || '').toLowerCase().includes(q)
  ).slice(0, 5);

  if (!matches.length) {
    box.style.display = 'none';
    box.innerHTML = '';
    return;
  }

  box.innerHTML = matches.map(c => `
    <button type="button" class="sugerencia-chip" onclick="seleccionarSugerenciaProducto(${idx}, '${c.id}')">
      <span><strong>${escaparHTML(c.nombre)}</strong> <small style="color:#666">(Stock: ${c.stock ?? 0})</small></span>
      <strong style="color:#2B3A8F">${formatoMoneda(c.precioUnitario)}</strong>
    </button>
  `).join('');
  box.style.display = 'flex';
}

function seleccionarSugerenciaProducto(idx, catalogoId) {
  const catalogo = leerStorage(KEYS.CATALOGO, []);
  const prod = catalogo.find(c => c.id === catalogoId);
  if (!prod || !estado.productos[idx]) return;

  estado.productos[idx].codigo = prod.codigo || '';
  estado.productos[idx].nombre = prod.nombre || '';
  estado.productos[idx].precioUnitario = prod.precioUnitario ?? 0;
  if (!(parseFloat(estado.productos[idx].cantidad) > 0)) {
    estado.productos[idx].cantidad = 1;
  }

  renderProductos();
  recalcularTotales();
  guardarBorrador();
}

function actualizarProducto(idx, campo, valor) {
  if (!estado.productos[idx]) return;
  estado.productos[idx][campo] = valor;
  if (campo === 'nombre') {
    mostrarSugerenciasProducto(idx, valor);
  } else if (campo === 'cantidad' || campo === 'precioUnitario') {
    const cant = parseFloat(estado.productos[idx].cantidad) || 0;
    const pu = parseFloat(estado.productos[idx].precioUnitario) || 0;
    const impEl = document.getElementById(`imp_${idx}`);
    if (impEl) impEl.textContent = formatoMoneda(cant * pu);
    recalcularTotales();
  }
  guardarBorrador();
}

function eliminarProducto(idx) {
  if (estado.productos.length <= 1) {
    estado.productos[0] = { id: generarId(), codigo: '', nombre: '', cantidad: 1, precioUnitario: '' };
  } else {
    estado.productos.splice(idx, 1);
  }
  renderProductos();
  recalcularTotales();
  guardarBorrador();
}

function agregarProductoANota(item) {
  if (estado.cobrada || estado.cancelada) {
    mostrarToast('🔒 Nota bloqueada. Abre una nueva nota.');
    return;
  }
  const idxVacia = estado.productos.findIndex(p => !p.nombre.trim() && !(parseFloat(p.precioUnitario) > 0));
  const nuevo = {
    id: generarId(),
    codigo: item.codigo || '',
    nombre: item.nombre || '',
    cantidad: 1,
    precioUnitario: item.precioUnitario || 0,
  };

  const idxExistente = estado.productos.findIndex(
    p => p.nombre.trim().toLowerCase() === nuevo.nombre.trim().toLowerCase() &&
         parseFloat(p.precioUnitario) === parseFloat(nuevo.precioUnitario)
  );

  if (idxExistente >= 0) {
    estado.productos[idxExistente].cantidad = (parseFloat(estado.productos[idxExistente].cantidad) || 0) + 1;
  } else if (idxVacia >= 0) {
    estado.productos[idxVacia] = nuevo;
  } else {
    estado.productos.push(nuevo);
  }

  renderProductos();
  recalcularTotales();
  guardarBorrador();
}

/* ─── CÁLCULO DE TOTALES ─── */
function obtenerTotalesNota(notaObj = null) {
  const prods = notaObj ? (notaObj.productos || []) : estado.productos;
  const ivaAct = notaObj ? !!notaObj.ivaActivo : estado.ivaActivo;
  const antRaw = notaObj ? notaObj.anticipo : document.getElementById('anticipoInput').value;

  const subtotal = prods.reduce((acc, p) => {
    const c = parseFloat(p.cantidad) || 0;
    const pu = parseFloat(p.precioUnitario) || 0;
    return acc + (c * pu);
  }, 0);

  const iva = ivaAct ? subtotal * 0.16 : 0;
  const total = subtotal + iva;
  const anticipo = Math.max(0, parseFloat(antRaw) || 0);
  const saldo = Math.max(0, total - anticipo);

  return { subtotal, iva, total, anticipo, saldo };
}

function recalcularTotales() {
  const { subtotal, iva, total, anticipo, saldo } = obtenerTotalesNota();

  document.getElementById('totalSubtotal').textContent = formatoMoneda(subtotal);
  document.getElementById('totalIva').textContent = formatoMoneda(iva);
  document.getElementById('totalFinal').textContent = formatoMoneda(total);
  document.getElementById('cobrarSubtext').textContent = `Total a cobrar: ${formatoMoneda(total)}`;

  const saldoRow = document.getElementById('saldoRow');
  if (anticipo > 0 && total > 0) {
    saldoRow.style.display = 'flex';
    document.getElementById('saldoLabel').textContent = saldo <= 0.009 ? 'LIQUIDADO (CAMBIO: ' + formatoMoneda(Math.max(0, anticipo - total)) + ')' : 'SALDO PENDIENTE';
    document.getElementById('saldoValue').textContent = formatoMoneda(saldo);
    document.getElementById('saldoValue').style.color = saldo <= 0.009 ? '#27ae60' : '#e67e22';
  } else {
    saldoRow.style.display = 'none';
  }
}

/* ─── SERIALIZAR Y GUARDAR NOTA ─── */
function construirObjetoNota(cobradaFlag) {
  const prodsValidos = estado.productos.filter(p => p.nombre.trim() !== '' || (parseFloat(p.precioUnitario) > 0));
  return {
    id: estado.notaId,
    numero: estado.numero,
    cliente: {
      nombre: document.getElementById('clienteNombre').value.trim(),
      telefono: document.getElementById('clienteTelefono').value.trim(),
      vendedor: document.getElementById('clienteVendedor').value.trim(),
      direccion: document.getElementById('clienteDireccion').value.trim(),
      email: document.getElementById('clienteEmail').value.trim(),
      fecha: document.getElementById('clienteFecha').value || hoyISO(),
    },
    productos: prodsValidos,
    ivaActivo: estado.ivaActivo,
    datosFactura: {
      rfc: document.getElementById('fiscalRFC').value.trim().toUpperCase(),
      cp: document.getElementById('fiscalCP').value.trim(),
      regimen: document.getElementById('fiscalRegimen').value.trim(),
    },
    facturada: estado.facturada,
    metodoPago: estado.metodoPago,
    anticipo: document.getElementById('anticipoInput').value.trim(),
    abonos: estado.abonos || [],
    observaciones: document.getElementById('observaciones').value.trim(),
    cobrada: cobradaFlag,
    cancelada: estado.cancelada,
    fechaCobro: cobradaFlag ? hoyISO() : '',
    actualizadoEn: new Date().toISOString(),
  };
}

function guardarBorrador() {
  if (estado.cobrada || estado.cancelada) return;
  const nota = construirObjetoNota(false);
  guardarStorage(KEYS.BORRADOR, nota);
}

function descontarInventarioPorNota(productosNota) {
  const catalogo = leerStorage(KEYS.CATALOGO, []);
  let huboCambios = false;

  productosNota.forEach(item => {
    const cantVendida = parseFloat(item.cantidad) || 0;
    if (cantVendida <= 0) return;
    const idx = catalogo.findIndex(c =>
      (item.codigo && c.codigo && c.codigo === item.codigo) ||
      (c.nombre.trim().toLowerCase() === item.nombre.trim().toLowerCase())
    );
    if (idx >= 0) {
      catalogo[idx].stock = Math.max(0, (parseFloat(catalogo[idx].stock) || 0) - cantVendida);
      catalogo[idx].vecesUsado = (catalogo[idx].vecesUsado || 0) + 1;
      huboCambios = true;
    }
  });

  if (huboCambios) guardarStorage(KEYS.CATALOGO, catalogo);
}

function devolverInventarioPorNota(productosNota) {
  const catalogo = leerStorage(KEYS.CATALOGO, []);
  let huboCambios = false;

  (productosNota || []).forEach(item => {
    const cantDevuelta = parseFloat(item.cantidad) || 0;
    if (cantDevuelta <= 0) return;
    const idx = catalogo.findIndex(c =>
      (item.codigo && c.codigo && c.codigo === item.codigo) ||
      (c.nombre.trim().toLowerCase() === item.nombre.trim().toLowerCase())
    );
    if (idx >= 0) {
      catalogo[idx].stock = (parseFloat(catalogo[idx].stock) || 0) + cantDevuelta;
      huboCambios = true;
    }
  });

  if (huboCambios) guardarStorage(KEYS.CATALOGO, catalogo);
}

function guardarClienteSiAplica(cliente) {
  if (!cliente || !cliente.nombre) return;
  const clientes = leerStorage(KEYS.CLIENTES, []);
  const idx = clientes.findIndex(c => c.nombre.trim().toLowerCase() === cliente.nombre.trim().toLowerCase());
  const registro = {
    nombre: cliente.nombre,
    telefono: cliente.telefono || (idx >= 0 ? clientes[idx].telefono : ''),
    direccion: cliente.direccion || (idx >= 0 ? clientes[idx].direccion : ''),
    email: cliente.email || (idx >= 0 ? clientes[idx].email : ''),
  };
  if (idx >= 0) clientes[idx] = registro;
  else clientes.unshift(registro);
  guardarStorage(KEYS.CLIENTES, clientes);
}

function guardarNotaEnHistorial(cobradaFlag) {
  const nota = construirObjetoNota(cobradaFlag);
  if (!nota.productos.length) {
    mostrarToast('⚠️ Agrega al menos un producto o servicio');
    return null;
  }

  const { anticipo, saldo } = obtenerTotalesNota(nota);

  // Si hay saldo pendiente real, la nota queda abierta en "Por Cobrar" para seguir abonando
  if (cobradaFlag && saldo > 0.009) {
    nota.cobrada = false;
    nota.fechaCobro = '';
  }

  // Registrar el anticipo inicial como primer abono para el Corte de Caja y seguimiento
  if (anticipo > 0 && (!nota.abonos || nota.abonos.length === 0)) {
    nota.abonos = [{
      fecha: nota.cliente?.fecha || hoyISO(),
      monto: anticipo,
      metodo: nota.metodoPago || 'efectivo',
    }];
  }

  const historial = leerStorage(KEYS.NOTAS, []);
  const idx = historial.findIndex(n => n.id === nota.id);
  const yaExistia = idx >= 0;

  if (yaExistia) {
    if (!historial[idx].stockDescontado && (nota.cobrada || anticipo > 0)) {
      descontarInventarioPorNota(nota.productos);
      nota.stockDescontado = true;
    } else {
      nota.stockDescontado = !!historial[idx].stockDescontado;
    }
    historial[idx] = nota;
  } else {
    descontarInventarioPorNota(nota.productos);
    nota.stockDescontado = true;
    historial.unshift(nota);
  }

  guardarStorage(KEYS.NOTAS, historial);
  guardarClienteSiAplica(nota.cliente);
  localStorage.removeItem(KEYS.BORRADOR);
  actualizarBadgesPendientes();
  return nota;
}

/* ─── BLOQUE A: ABONOS PARCIALES Y CANCELACIÓN CON DEVOLUCIÓN ─── */
function registrarAbonoNota(notaId) {
  const historial = leerStorage(KEYS.NOTAS, []);
  const idx = historial.findIndex(n => n.id === notaId);
  if (idx < 0) return;

  const nota = historial[idx];
  if (nota.cancelada) {
    mostrarToast('⚠️ No se puede abonar una nota cancelada');
    return;
  }

  const { total, anticipo, saldo } = obtenerTotalesNota(nota);
  if (saldo <= 0.009) {
    mostrarToast('✓ Esta nota ya está liquidada');
    return;
  }

  const entrada = prompt(
    `Nota #${formatoFolio(nota.numero)} (${nota.cliente?.nombre || 'Cliente general'})\n` +
    `Total: ${formatoMoneda(total)} | Abonado: ${formatoMoneda(anticipo)}\n` +
    `Saldo pendiente: ${formatoMoneda(saldo)}\n\n` +
    `Ingresa el monto del abono ($):`,
    saldo.toFixed(2)
  );

  if (entrada === null) return;
  const montoAbono = parseFloat(entrada.replace(',', '.'));
  if (isNaN(montoAbono) || montoAbono <= 0) {
    mostrarToast('⚠️ Ingresa un monto válido mayor a $0');
    return;
  }

  const nuevoAnticipo = anticipo + montoAbono;
  const nuevoSaldo = Math.max(0, total - nuevoAnticipo);

  if (!Array.isArray(nota.abonos)) nota.abonos = [];
  nota.abonos.push({
    fecha: hoyISO(),
    monto: montoAbono,
    metodo: nota.metodoPago || 'efectivo',
  });

  nota.anticipo = nuevoAnticipo.toFixed(2);
  if (nuevoSaldo <= 0.009) {
    nota.cobrada = true;
    nota.fechaCobro = hoyISO();
  }
  nota.actualizadoEn = new Date().toISOString();

  historial[idx] = nota;
  guardarStorage(KEYS.NOTAS, historial);

  if (estado.notaId === nota.id) {
    cargarNotaEnEditor(nota);
  }

  actualizarBadgesPendientes();
  renderHistorialLista();

  if (nota.cobrada) {
    mostrarToast(`✅ Nota #${formatoFolio(nota.numero)} liquidada y marcada como COBRADA`);
  } else {
    mostrarToast(`💵 Abono registrado. Saldo restante: ${formatoMoneda(nuevoSaldo)}`);
  }
}

function cancelarNotaConDevolucion(notaId) {
  const historial = leerStorage(KEYS.NOTAS, []);
  const idx = historial.findIndex(n => n.id === notaId);
  if (idx < 0) return;

  const nota = historial[idx];
  if (nota.cancelada) {
    mostrarToast('Esta nota ya está cancelada');
    return;
  }

  const ok = confirm(
    `¿Cancelar la Nota #${formatoFolio(nota.numero)}?\n\n` +
    `• Se devolverán al inventario todas las piezas de esta nota.\n` +
    `• La nota quedará marcada como CANCELADA y no sumará en ventas.`
  );
  if (!ok) return;

  if (nota.stockDescontado !== false) {
    devolverInventarioPorNota(nota.productos);
  }

  nota.cancelada = true;
  nota.cobrada = false;
  nota.actualizadoEn = new Date().toISOString();
  historial[idx] = nota;
  guardarStorage(KEYS.NOTAS, historial);

  if (estado.notaId === nota.id) {
    cargarNotaEnEditor(nota);
  }

  actualizarBadgesPendientes();
  renderHistorialLista();
  mostrarToast(`❌ Nota #${formatoFolio(nota.numero)} cancelada y stock devuelto`);
}

/* ─── IMPRESIÓN DE TICKET 58MM ─── */
function imprimirTicket58mm(nota) {
  const cfg = leerStorage(KEYS.CONFIG, { nombre: 'MI NEGOCIO', mensaje: 'Gracias por su compra.', logoUrl: '' });
  const { subtotal, iva, total, anticipo, saldo } = obtenerTotalesNota(nota);

  const filasHTML = (nota.productos || []).map(p => {
    const c = parseFloat(p.cantidad) || 0;
    const pu = parseFloat(p.precioUnitario) || 0;
    return `
      <tr>
        <td style="padding:2px 0;font-size:11px" colspan="3"><strong>${escaparHTML(p.nombre)}</strong></td>
      </tr>
      <tr>
        <td style="padding-bottom:4px;font-size:10px">${c} x ${formatoMoneda(pu)}</td>
        <td></td>
        <td style="padding-bottom:4px;font-size:11px;text-align:right">${formatoMoneda(c * pu)}</td>
      </tr>
    `;
  }).join('');

  const abonosHTML = (nota.abonos && nota.abonos.length)
    ? `<div style="border-top:1px dashed #000;margin-top:4px;padding-top:4px;font-size:10px">
        <strong>Historial de abonos:</strong><br/>
        ${nota.abonos.map(a => `• ${a.fecha}: ${formatoMoneda(a.monto)}`).join('<br/>')}
       </div>`
    : '';

  const ventana = window.open('', '_blank', 'width=320,height=600');
  if (!ventana) {
    window.print();
    return;
  }

  ventana.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8" />
      <title>Ticket #${formatoFolio(nota.numero)}</title>
      <style>
        @page { margin: 0; size: 58mm auto; }
        body {
          font-family: 'Courier New', monospace;
          width: 54mm;
          margin: 0 auto;
          padding: 4mm 2mm;
          color: #000;
          font-size: 11px;
        }
        .center { text-align: center; }
        .line { border-top: 1px dashed #000; margin: 5px 0; }
        table { width: 100%; border-collapse: collapse; }
      </style>
    </head>
    <body>
      <div class="center">
        ${cfg.logoUrl ? `<img src="${escaparHTML(cfg.logoUrl)}" style="max-width:34mm;max-height:16mm;margin-bottom:3px" /><br/>` : ''}
        <strong style="font-size:13px">${escaparHTML(cfg.nombre || 'NOTA DE REMISIÓN')}</strong><br/>
        <span>Folio: #${formatoFolio(nota.numero)}</span><br/>
        <span>Fecha: ${escaparHTML(nota.cliente?.fecha || hoyISO())}</span>
      </div>
      <div class="line"></div>
      <div>
        <strong>Cliente:</strong> ${escaparHTML(nota.cliente?.nombre || 'Público en general')}<br/>
        ${nota.cliente?.telefono ? `<strong>Tel:</strong> ${escaparHTML(nota.cliente.telefono)}<br/>` : ''}
        ${nota.cliente?.vendedor ? `<strong>Atendió:</strong> ${escaparHTML(nota.cliente.vendedor)}<br/>` : ''}
        <strong>Pago:</strong> ${nombreMetodoPago(nota.metodoPago)}
      </div>
      <div class="line"></div>
      <table>${filasHTML}</table>
      <div class="line"></div>
      <table>
        <tr><td>Subtotal:</td><td style="text-align:right">${formatoMoneda(subtotal)}</td></tr>
        ${nota.ivaActivo ? `<tr><td>I.V.A. (16%):</td><td style="text-align:right">${formatoMoneda(iva)}</td></tr>` : ''}
        <tr><td><strong>TOTAL:</strong></td><td style="text-align:right"><strong>${formatoMoneda(total)}</strong></td></tr>
        ${anticipo > 0 ? `<tr><td>Abonado:</td><td style="text-align:right">${formatoMoneda(anticipo)}</td></tr>` : ''}
        ${anticipo > 0 ? `<tr><td><strong>Saldo:</strong></td><td style="text-align:right"><strong>${formatoMoneda(saldo)}</strong></td></tr>` : ''}
      </table>
      ${abonosHTML}
      ${nota.observaciones ? `<div class="line"></div><div style="font-size:10px">Obs: ${escaparHTML(nota.observaciones)}</div>` : ''}
      <div class="line"></div>
      <div class="center" style="font-size:10px;margin-top:6px">
        ${escaparHTML(cfg.mensaje || 'Gracias por su compra.')}<br/>
        <strong>${nota.cancelada ? '*** CANCELADA ***' : (nota.cobrada ? '*** PAGADO ***' : '*** POR COBRAR ***')}</strong>
      </div>
      <script>
        window.onload = function() { window.print(); setTimeout(() => window.close(), 400); };
      </script>
    </body>
    </html>
  `);
  ventana.document.close();
}

/* ─── COMPARTIR POR WHATSAPP ─── */
function compartirPorWhatsApp() {
  const nota = construirObjetoNota(estado.cobrada);
  if (!nota.productos.length) {
    mostrarToast('⚠️ Agrega productos antes de compartir');
    return;
  }

  const cfg = leerStorage(KEYS.CONFIG, { nombre: 'Nota de Remisión', mensaje: 'Gracias por su compra.' });
  const { subtotal, iva, total, anticipo, saldo } = obtenerTotalesNota(nota);

  const lineasProds = nota.productos.map(p => {
    const c = parseFloat(p.cantidad) || 0;
    const pu = parseFloat(p.precioUnitario) || 0;
    return `• ${c} x ${p.nombre} = ${formatoMoneda(c * pu)}`;
  }).join('\n');

  let texto = `*${cfg.nombre || 'NOTA DE REMISIÓN'}*\n`;
  texto += `Folio: *#${formatoFolio(nota.numero)}*\n`;
  texto += `Fecha: ${nota.cliente.fecha}\n`;
  if (nota.cliente.nombre) texto += `Cliente: ${nota.cliente.nombre}\n`;
  texto += `\n*Detalle:*\n${lineasProds}\n\n`;
  if (nota.ivaActivo) {
    texto += `Subtotal: ${formatoMoneda(subtotal)}\n`;
    texto += `I.V.A. (16%): ${formatoMoneda(iva)}\n`;
  }
  texto += `*TOTAL: ${formatoMoneda(total)}*\n`;
  texto += `Método de pago: ${nombreMetodoPago(nota.metodoPago)}\n`;
  if (anticipo > 0) {
    texto += `Abonado: ${formatoMoneda(anticipo)}\n`;
    texto += `*Saldo pendiente: ${formatoMoneda(saldo)}*\n`;
  }
  texto += `Estado: ${nota.cancelada ? '❌ CANCELADA' : (nota.cobrada ? '✅ COBRADA' : '🕒 POR COBRAR')}\n`;
  if (nota.observaciones) texto += `\nObs: ${nota.observaciones}\n`;
  if (cfg.mensaje) texto += `\n_${cfg.mensaje}_`;

  const telLimpio = (nota.cliente.telefono || '').replace(/\D/g, '');
  const prefijo = telLimpio.length === 10 ? `52${telLimpio}` : telLimpio;
  const url = `https://wa.me/${prefijo}?text=${encodeURIComponent(texto)}`;
  window.open(url, '_blank');
}

/* ─── EVENTOS PRINCIPALES ─── */
function inicializarEventos() {
  document.getElementById('btnMenu').addEventListener('click', () => {
    actualizarBadgesPendientes();
    document.getElementById('overlayMenu').style.display = 'flex';
  });

  document.getElementById('btnNuevaNota2').addEventListener('click', () => accionNuevaNota());

  document.getElementById('btnAgregarFila').addEventListener('click', () => {
    estado.productos.push({ id: generarId(), codigo: '', nombre: '', cantidad: 1, precioUnitario: '' });
    renderProductos();
    guardarBorrador();
  });

  document.getElementById('ivaToggle').addEventListener('change', (e) => {
    estado.ivaActivo = e.target.checked;
    actualizarUIEstadoNota();
    recalcularTotales();
    guardarBorrador();
  });

  document.getElementById('facturadaToggle').addEventListener('change', (e) => {
    estado.facturada = e.target.checked;
    document.getElementById('facturadaCheck').textContent = estado.facturada ? '✓' : '○';
    guardarBorrador();
  });

  document.getElementById('btnEfectivo').addEventListener('click', () => {
    if (estado.cobrada || estado.cancelada) return;
    estado.metodoPago = 'efectivo';
    actualizarUIEstadoNota();
    guardarBorrador();
  });

  document.getElementById('btnTransferencia').addEventListener('click', () => {
    if (estado.cobrada || estado.cancelada) return;
    estado.metodoPago = 'transferencia';
    actualizarUIEstadoNota();
    guardarBorrador();
  });

  const btnTarjeta = document.getElementById('btnTarjeta');
  if (btnTarjeta) {
    btnTarjeta.addEventListener('click', () => {
      if (estado.cobrada || estado.cancelada) return;
      estado.metodoPago = 'tarjeta';
      actualizarUIEstadoNota();
      guardarBorrador();
    });
  }

  document.getElementById('anticipoInput').addEventListener('input', () => {
    recalcularTotales();
    guardarBorrador();
  });

  ['clienteNombre', 'clienteTelefono', 'clienteVendedor', 'clienteDireccion', 'clienteEmail', 'clienteFecha', 'fiscalRFC', 'fiscalCP', 'fiscalRegimen', 'observaciones'].forEach(id => {
    document.getElementById(id).addEventListener('input', guardarBorrador);
  });

  document.getElementById('clienteNombre').addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    const box = document.getElementById('autocompleteContainer');
    if (!q) { box.style.display = 'none'; return; }
    const clientes = leerStorage(KEYS.CLIENTES, []);
    const matches = clientes.filter(c => c.nombre.toLowerCase().includes(q)).slice(0, 5);
    if (!matches.length) { box.style.display = 'none'; return; }

    box.innerHTML = matches.map((c, i) => `
      <div class="autocomplete-item" onclick="seleccionarClienteAuto(${i}, '${escaparHTML(q)}')">
        <strong>${escaparHTML(c.nombre)}</strong>
        ${c.telefono ? `<span style="font-size:11px;color:#666"> · ${escaparHTML(c.telefono)}</span>` : ''}
      </div>
    `).join('');
    box.style.display = 'block';
  });

  document.getElementById('btnGuardarPendiente').addEventListener('click', () => {
    const nota = guardarNotaEnHistorial(false);
    if (!nota) return;
    mostrarToast(`🕒 Nota #${formatoFolio(nota.numero)} guardada como Por Cobrar`);
    accionNuevaNota(true);
  });

  document.getElementById('btnCobrar').addEventListener('click', () => {
    if (estado.cobrada || estado.cancelada) {
      imprimirTicket58mm(construirObjetoNota(estado.cobrada));
      return;
    }
    const nota = guardarNotaEnHistorial(true);
    if (!nota) return;

    const { saldo } = obtenerTotalesNota(nota);
    if (nota.cobrada) {
      mostrarToast(`✅ Nota #${formatoFolio(nota.numero)} cobrada al 100%`);
    } else {
      mostrarToast(`🕒 Anticipo registrado · Saldo ${formatoMoneda(saldo)} enviado a Por Cobrar`);
    }

    imprimirTicket58mm(nota);
    accionNuevaNota(true);
  });

  document.getElementById('btnWhatsapp').addEventListener('click', compartirPorWhatsApp);

  document.getElementById('btnCatalogo').addEventListener('click', abrirModalCatalogo);
  document.getElementById('btnCerrarCatalogo').addEventListener('click', () => {
    document.getElementById('overlayCatalogo').style.display = 'none';
  });
  document.getElementById('btnCatalogoAgregar').addEventListener('click', agregarRapidoCatalogo);
  document.getElementById('catalogoBusqueda').addEventListener('input', renderListaCatalogoModal);

  document.getElementById('btnEscanear').addEventListener('click', abrirEscaner);
  document.getElementById('btnCerrarEscaner').addEventListener('click', cerrarEscaner);
  document.getElementById('btnListoEscaner').addEventListener('click', cerrarEscaner);
  document.getElementById('btnConfirmarAgregarScan').addEventListener('click', confirmarProductoEscaneado);
  document.getElementById('btnIgnorarScan').addEventListener('click', () => {
    estado.codigoPendienteConfirm = null;
    document.getElementById('escanerConfirmCard').style.display = 'none';
    document.getElementById('escanerEstado').textContent = 'Apunta al siguiente código...';
  });

  document.getElementById('btnCerrarEtiqueta').addEventListener('click', () => {
    document.getElementById('overlayEtiqueta').style.display = 'none';
  });
  document.getElementById('btnImprimirEtiqueta').addEventListener('click', () => window.print());

  document.getElementById('btnGenerarCodigoInv').addEventListener('click', () => {
    const rand = Math.floor(1000 + Math.random() * 9000);
    document.getElementById('invCodigoInput').value = `PROD-${rand}`;
  });

  document.getElementById('busquedaHistorialInput').addEventListener('input', renderHistorialLista);
}

function seleccionarClienteAuto(idx, q) {
  const clientes = leerStorage(KEYS.CLIENTES, []);
  const matches = clientes.filter(c => c.nombre.toLowerCase().includes(q)).slice(0, 5);
  const c = matches[idx];
  if (!c) return;
  document.getElementById('clienteNombre').value = c.nombre || '';
  document.getElementById('clienteTelefono').value = c.telefono || '';
  document.getElementById('clienteDireccion').value = c.direccion || '';
  document.getElementById('clienteEmail').value = c.email || '';
  document.getElementById('autocompleteContainer').style.display = 'none';
  guardarBorrador();
}

/* ─── NAVEGACIÓN ENTRE VISTAS ─── */
function cerrarMenu() {
  document.getElementById('overlayMenu').style.display = 'none';
}

function mostrarVista(vista) {
  cerrarMenu();
  const vistas = ['vistaHistorial', 'vistaInventario', 'vistaGastos', 'vistaClientes', 'vistaReportes', 'vistaConfig'];
  vistas.forEach(v => {
    const el = document.getElementById(v);
    if (el) el.style.display = 'none';
  });

  if (vista === 'pendientes' || vista === 'historial' || vista === 'iva') {
    estado.vistaActual = vista;
    const titulos = {
      pendientes: 'Notas por Cobrar',
      historial: 'Historial de Ventas',
      iva: 'Notas con I.V.A.',
    };
    document.getElementById('historialTitulo').textContent = titulos[vista];
    document.getElementById('busquedaHistorialInput').value = '';
    renderHistorialLista();
    document.getElementById('vistaHistorial').style.display = 'flex';
  } else if (vista === 'inventario') {
    renderInventarioLista();
    document.getElementById('vistaInventario').style.display = 'flex';
  } else if (vista === 'gastos') {
    document.getElementById('gastoFecha').value = hoyISO();
    renderGastosVista();
    document.getElementById('vistaGastos').style.display = 'flex';
  } else if (vista === 'clientes') {
    renderClientesVista();
    document.getElementById('vistaClientes').style.display = 'flex';
  } else if (vista === 'reportes' || vista === 'finanzas') {
    if (!estado.fechaCorte) estado.fechaCorte = hoyISO();
    cambiarTabReporte(estado.tabReporteActual || 'corte');
    document.getElementById('vistaReportes').style.display = 'flex';
  } else if (vista === 'config') {
    const cfg = leerStorage(KEYS.CONFIG, { nombre: '', mensaje: 'Gracias por su compra.', folioInicial: 1, logoUrl: '' });
    document.getElementById('configNombre').value = cfg.nombre || '';
    document.getElementById('configMensaje').value = cfg.mensaje || '';
    document.getElementById('configFolio').value = cfg.folioInicial || 1;
    document.getElementById('configLogoUrl').value = cfg.logoUrl || '';
    document.getElementById('vistaConfig').style.display = 'flex';
  }
}

function cerrarVista(nombre) {
  const mapa = {
    historial: 'vistaHistorial',
    inventario: 'vistaInventario',
    gastos: 'vistaGastos',
    clientes: 'vistaClientes',
    reportes: 'vistaReportes',
    finanzas: 'vistaReportes',
    config: 'vistaConfig',
  };
  if (mapa[nombre] && document.getElementById(mapa[nombre])) {
    document.getElementById(mapa[nombre]).style.display = 'none';
  }
}

function actualizarBadgesPendientes() {
  const historial = leerStorage(KEYS.NOTAS, []);
  const pendientes = historial.filter(n => !n.cobrada && !n.cancelada);
  const count = pendientes.length;

  const navWrap = document.getElementById('badgeContainer');
  const navBadge = document.getElementById('navbarBadge');
  const menuBadge = document.getElementById('menuBadge');
  const menuSub = document.getElementById('menuPendientesSub');

  if (count > 0) {
    navWrap.style.display = 'flex';
    navBadge.textContent = count;
    menuBadge.style.display = 'inline-block';
    menuBadge.textContent = count;
    const totalPorCobrar = pendientes.reduce((acc, n) => acc + obtenerTotalesNota(n).saldo, 0);
    menuSub.textContent = `${count} pendiente(s) · ${formatoMoneda(totalPorCobrar)}`;
  } else {
    navWrap.style.display = 'none';
    menuBadge.style.display = 'none';
    menuSub.textContent = 'Sin pendientes';
  }
}

/* ─── RENDER HISTORIAL / PENDIENTES / IVA ─── */
function renderHistorialLista() {
  const cont = document.getElementById('historialLista');
  const q = (document.getElementById('busquedaHistorialInput').value || '').trim().toLowerCase();
  let lista = leerStorage(KEYS.NOTAS, []);

  if (estado.vistaActual === 'pendientes') {
    lista = lista.filter(n => !n.cobrada && !n.cancelada);
  } else if (estado.vistaActual === 'iva') {
    lista = lista.filter(n => n.ivaActivo && !n.cancelada);
  }

  if (q) {
    lista = lista.filter(n =>
      formatoFolio(n.numero).includes(q) ||
      (n.cliente?.nombre || '').toLowerCase().includes(q)
    );
  }

  if (!lista.length) {
    cont.innerHTML = `<div class="empty-state">No hay notas para mostrar en esta sección.</div>`;
    return;
  }

  cont.innerHTML = lista.map(n => {
    const { total, anticipo, saldo } = obtenerTotalesNota(n);
    const estadoBadge = n.cancelada
      ? `<span class="badge-estado cancelada">✕ CANCELADA</span>`
      : (n.cobrada
          ? `<span class="badge-estado cobrada">✓ COBRADA</span>`
          : `<span class="badge-estado pendiente">🕒 POR COBRAR</span>`);

    const abonosResumen = (n.abonos && n.abonos.length)
      ? `<div style="font-size:11px;color:#27ae60;margin-top:4px">
           Abonos: ${n.abonos.map(a => `${a.fecha} (${formatoMoneda(a.monto)})`).join(' · ')}
         </div>`
      : '';

    return `
      <div class="card historial-card" style="${n.cancelada ? 'opacity:0.72' : ''}">
        <div class="historial-top">
          <div>
            <strong>Nota #${formatoFolio(n.numero)}</strong> · ${escaparHTML(n.cliente?.nombre || 'Público general')}
            <div style="font-size:11px;color:#666">${escaparHTML(n.cliente?.fecha || '')} · ${n.productos?.length || 0} art. · ${nombreMetodoPago(n.metodoPago)}</div>
          </div>
          ${estadoBadge}
        </div>

        <div class="historial-montos">
          <span>Total: <strong>${formatoMoneda(total)}</strong></span>
          ${anticipo > 0 ? `<span>Abonado: <strong>${formatoMoneda(anticipo)}</strong></span>` : ''}
          ${(!n.cobrada && !n.cancelada) ? `<span style="color:#e67e22">Saldo: <strong>${formatoMoneda(saldo)}</strong></span>` : ''}
        </div>
        ${abonosResumen}

        <div class="historial-acciones">
          <button type="button" class="btn-card-action" onclick="abrirNotaDesdeHistorial('${n.id}')">👁️ Abrir</button>
          <button type="button" class="btn-card-action" onclick="reimprimirDesdeHistorial('${n.id}')">🖨️ Ticket</button>
          ${(!n.cobrada && !n.cancelada) ? `<button type="button" class="btn-card-action success" onclick="registrarAbonoNota('${n.id}')">💵 Abonar / Liquidar</button>` : ''}
          ${!n.cancelada ? `<button type="button" class="btn-card-action danger" onclick="cancelarNotaConDevolucion('${n.id}')">❌ Cancelar</button>` : ''}
        </div>
      </div>
    `;
  }).join('');
}

function abrirNotaDesdeHistorial(id) {
  const historial = leerStorage(KEYS.NOTAS, []);
  const nota = historial.find(n => n.id === id);
  if (!nota) return;
  cerrarVista('historial');
  cargarNotaEnEditor(nota);
  mostrarToast(`📄 Nota #${formatoFolio(nota.numero)} cargada`);
}

function reimprimirDesdeHistorial(id) {
  const historial = leerStorage(KEYS.NOTAS, []);
  const nota = historial.find(n => n.id === id);
  if (nota) imprimirTicket58mm(nota);
}

/* ─── CATÁLOGO E INVENTARIO ─── */
function abrirModalCatalogo() {
  document.getElementById('catalogoNombreInput').value = '';
  document.getElementById('catalogoPrecioInput').value = '';
  document.getElementById('catalogoBusqueda').value = '';
  renderListaCatalogoModal();
  document.getElementById('overlayCatalogo').style.display = 'flex';
}

function agregarRapidoCatalogo() {
  const nombre = document.getElementById('catalogoNombreInput').value.trim();
  const precio = parseFloat(document.getElementById('catalogoPrecioInput').value) || 0;
  if (!nombre) {
    mostrarToast('⚠️ Escribe el nombre del producto');
    return;
  }
  const catalogo = leerStorage(KEYS.CATALOGO, []);
  catalogo.unshift({
    id: generarId(),
    codigo: `PROD-${Math.floor(1000 + Math.random() * 9000)}`,
    nombre,
    precioUnitario: precio,
    stock: 0,
    minimo: 5,
    vecesUsado: 0,
  });
  guardarStorage(KEYS.CATALOGO, catalogo);
  document.getElementById('catalogoNombreInput').value = '';
  document.getElementById('catalogoPrecioInput').value = '';
  renderListaCatalogoModal();
  mostrarToast('⭐ Agregado al catálogo');
}

function renderListaCatalogoModal() {
  const catalogo = leerStorage(KEYS.CATALOGO, []);
  const wrapBusq = document.getElementById('catalogoBusquedaWrap');
  wrapBusq.style.display = catalogo.length > 3 ? 'flex' : 'none';

  const q = (document.getElementById('catalogoBusqueda').value || '').trim().toLowerCase();
  const filtrados = q
    ? catalogo.filter(c => c.nombre.toLowerCase().includes(q) || (c.codigo || '').toLowerCase().includes(q))
    : catalogo;

  const lista = document.getElementById('catalogoLista');
  if (!filtrados.length) {
    lista.innerHTML = `<div class="empty-state">No hay productos en el catálogo.</div>`;
    return;
  }

  lista.innerHTML = filtrados.map(c => `
    <div class="catalogo-item" onclick="seleccionarDeCatalogo('${c.id}')">
      <div>
        <strong>${escaparHTML(c.nombre)}</strong>
        <div style="font-size:11px;color:#666">${c.codigo ? escaparHTML(c.codigo) + ' · ' : ''}Stock: ${c.stock ?? 0}</div>
      </div>
      <div style="font-weight:700;color:#2B3A8F">${formatoMoneda(c.precioUnitario)}</div>
    </div>
  `).join('');
}

function seleccionarDeCatalogo(id) {
  const catalogo = leerStorage(KEYS.CATALOGO, []);
  const prod = catalogo.find(c => c.id === id);
  if (!prod) return;
  agregarProductoANota(prod);
  document.getElementById('overlayCatalogo').style.display = 'none';
  mostrarToast(`＋ ${prod.nombre}`);
}

function accionGuardarInventario() {
  const nombre = document.getElementById('invNombreInput').value.trim();
  const codigo = document.getElementById('invCodigoInput').value.trim();
  const stock = parseFloat(document.getElementById('invStockInput').value);
  const precio = parseFloat(document.getElementById('invPrecioInput').value) || 0;

  if (!nombre) {
    mostrarToast('⚠️ Escribe el nombre del producto');
    return;
  }

  const catalogo = leerStorage(KEYS.CATALOGO, []);
  const idx = catalogo.findIndex(c =>
    (codigo && c.codigo && c.codigo.toLowerCase() === codigo.toLowerCase()) ||
    c.nombre.trim().toLowerCase() === nombre.toLowerCase()
  );

  if (idx >= 0) {
    catalogo[idx].nombre = nombre;
    if (codigo) catalogo[idx].codigo = codigo;
    if (!isNaN(stock)) catalogo[idx].stock = stock;
    catalogo[idx].precioUnitario = precio;
  } else {
    catalogo.unshift({
      id: generarId(),
      codigo: codigo || `PROD-${Math.floor(1000 + Math.random() * 9000)}`,
      nombre,
      precioUnitario: precio,
      stock: isNaN(stock) ? 0 : stock,
      minimo: 5,
      vecesUsado: 0,
    });
  }

  guardarStorage(KEYS.CATALOGO, catalogo);
  document.getElementById('invNombreInput').value = '';
  document.getElementById('invCodigoInput').value = '';
  document.getElementById('invStockInput').value = '';
  document.getElementById('invPrecioInput').value = '';
  renderInventarioLista();
  mostrarToast('💾 Producto guardado en inventario');
}

function renderInventarioLista() {
  const cont = document.getElementById('inventarioLista');
  const catalogo = leerStorage(KEYS.CATALOGO, []);

  if (!catalogo.length) {
    cont.innerHTML = `<div class="empty-state">Aún no tienes productos registrados en el inventario.</div>`;
    return;
  }

  cont.innerHTML = catalogo.map(c => {
    const bajo = (parseFloat(c.stock) || 0) <= (c.minimo || 5);
    return `
      <div class="card historial-card">
        <div class="historial-top">
          <div>
            <strong>${escaparHTML(c.nombre)}</strong>
            <div style="font-size:11px;color:#666">Clave: ${escaparHTML(c.codigo || 'Sin clave')} · Precio: <strong>${formatoMoneda(c.precioUnitario)}</strong></div>
          </div>
          <span class="badge-estado ${bajo ? 'pendiente' : 'cobrada'}">Stock: ${c.stock ?? 0}</span>
        </div>
        <div class="historial-acciones">
          <button type="button" class="btn-card-action" onclick="editarProductoInventario('${c.id}')">✏️ Editar</button>
          <button type="button" class="btn-card-action" onclick="abrirEtiquetaProducto('${c.id}')">🏷️ Etiqueta</button>
          <button type="button" class="btn-card-action danger" onclick="eliminarProductoInventario('${c.id}')">🗑️ Eliminar</button>
        </div>
      </div>
    `;
  }).join('');
}

function editarProductoInventario(id) {
  const catalogo = leerStorage(KEYS.CATALOGO, []);
  const p = catalogo.find(c => c.id === id);
  if (!p) return;
  document.getElementById('invNombreInput').value = p.nombre || '';
  document.getElementById('invCodigoInput').value = p.codigo || '';
  document.getElementById('invStockInput').value = p.stock ?? 0;
  document.getElementById('invPrecioInput').value = p.precioUnitario ?? 0;
  document.getElementById('vistaInventario').scrollTop = 0;
  mostrarToast('✏️ Edita los datos arriba y toca Guardar');
}

function eliminarProductoInventario(id) {
  if (!confirm('¿Eliminar este producto del inventario?')) return;
  const catalogo = leerStorage(KEYS.CATALOGO, []).filter(c => c.id !== id);
  guardarStorage(KEYS.CATALOGO, catalogo);
  renderInventarioLista();
  mostrarToast('🗑️ Producto eliminado');
}

/* ─── ETIQUETAS CON CÓDIGO DE BARRAS LINEAL ─── */
function abrirEtiquetaProducto(id) {
  const catalogo = leerStorage(KEYS.CATALOGO, []);
  const p = catalogo.find(c => c.id === id);
  if (!p) return;
  const cfg = leerStorage(KEYS.CONFIG, { nombre: 'MI NEGOCIO' });
  const codigo = p.codigo || 'PROD-0001';

  document.getElementById('etiquetaEmpresa').textContent = (cfg.nombre || 'MI NEGOCIO').toUpperCase();
  document.getElementById('etiquetaCodigoTxt').textContent = codigo;
  document.getElementById('etiquetaNombreTxt').textContent = p.nombre;
  document.getElementById('etiquetaPrecioTxt').textContent = formatoMoneda(p.precioUnitario);

  const box = document.getElementById('etiquetaQrContainer');
  box.innerHTML = `<svg id="barcodeSvg"></svg>`;
  if (window.JsBarcode) {
    try {
      JsBarcode('#barcodeSvg', codigo, {
        format: 'CODE128',
        width: 1.7,
        height: 44,
        displayValue: false,
        margin: 2,
      });
    } catch (e) {
      box.textContent = codigo;
    }
  }

  document.getElementById('overlayEtiqueta').style.display = 'flex';
}

/* ─── ESCÁNER DE CÁMARA CON CONFIRMACIÓN ─── */
function abrirEscaner() {
  if (estado.cobrada || estado.cancelada) {
    mostrarToast('🔒 Nota bloqueada');
    return;
  }
  estado.escanerConteo = 0;
  estado.codigoPendienteConfirm = null;
  document.getElementById('escanerContador').textContent = 'Productos agregados en esta sesión: 0';
  document.getElementById('escanerConfirmCard').style.display = 'none';
  document.getElementById('escanerEstado').textContent = 'Iniciando cámara...';
  document.getElementById('overlayEscaner').style.display = 'flex';

  if (!window.Html5Qrcode) {
    document.getElementById('escanerEstado').textContent = '⚠️ Librería de escáner no cargada.';
    return;
  }

  estado.escanerInstancia = new Html5Qrcode('readerEscaner');
  estado.escanerInstancia.start(
    { facingMode: 'environment' },
    { fps: 10, qrbox: { width: 240, height: 140 } },
    onCodigoEscaneado,
    () => {}
  ).then(() => {
    estado.escanerActivo = true;
    document.getElementById('escanerEstado').textContent = 'Cámara lista · Apunta al código';
  }).catch(() => {
    document.getElementById('escanerEstado').textContent = '⚠️ No se pudo acceder a la cámara.';
  });
}

function onCodigoEscaneado(decodedText) {
  const ahora = Date.now();
  if (decodedText === estado.ultimoCodigoLeido && (ahora - estado.ultimoTiempoLeido) < 2000) return;
  estado.ultimoCodigoLeido = decodedText;
  estado.ultimoTiempoLeido = ahora;

  const catalogo = leerStorage(KEYS.CATALOGO, []);
  const encontrado = catalogo.find(c => (c.codigo || '').trim().toLowerCase() === decodedText.trim().toLowerCase());

  if (encontrado) {
    estado.codigoPendienteConfirm = encontrado;
    document.getElementById('escanerConfirmNombre').textContent = encontrado.nombre;
    document.getElementById('escanerConfirmMeta').textContent = `Clave: ${encontrado.codigo} · Stock: ${encontrado.stock ?? 0}`;
    document.getElementById('escanerConfirmPrecio').textContent = formatoMoneda(encontrado.precioUnitario);
    document.getElementById('escanerConfirmCard').style.display = 'block';
    document.getElementById('escanerEstado').textContent = '✓ Código detectado';
  } else {
    estado.codigoPendienteConfirm = { codigo: decodedText, nombre: `Producto ${decodedText}`, precioUnitario: 0 };
    document.getElementById('escanerConfirmNombre').textContent = `Código no registrado: ${decodedText}`;
    document.getElementById('escanerConfirmMeta').textContent = 'Se agregará con precio $0.00 para editar';
    document.getElementById('escanerConfirmPrecio').textContent = '$0.00';
    document.getElementById('escanerConfirmCard').style.display = 'block';
    document.getElementById('escanerEstado').textContent = '⚠️ Código nuevo detectado';
  }
}

function confirmarProductoEscaneado() {
  if (!estado.codigoPendienteConfirm) return;
  agregarProductoANota(estado.codigoPendienteConfirm);
  estado.escanerConteo += 1;
  document.getElementById('escanerContador').textContent = `Productos agregados en esta sesión: ${estado.escanerConteo}`;
  document.getElementById('escanerConfirmCard').style.display = 'none';
  estado.codigoPendienteConfirm = null;
  mostrarToast('＋ Producto agregado');
}

function cerrarEscaner() {
  if (estado.escanerInstancia && estado.escanerActivo) {
    estado.escanerInstancia.stop().catch(() => {}).finally(() => {
      estado.escanerActivo = false;
      document.getElementById('overlayEscaner').style.display = 'none';
    });
  } else {
    document.getElementById('overlayEscaner').style.display = 'none';
  }
}

/* ─── GASTOS ─── */
function setGastoCat(btn, cat) {
  estado.gastoCategoria = cat;
  document.querySelectorAll('.cat-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
}

function accionGuardarGasto() {
  const concepto = document.getElementById('gastoConcepto').value.trim();
  const monto = parseFloat(document.getElementById('gastoMonto').value);
  const fecha = document.getElementById('gastoFecha').value || hoyISO();

  if (!concepto || isNaN(monto) || monto <= 0) {
    mostrarToast('⚠️ Completa concepto y monto válido');
    return;
  }

  const gastos = leerStorage(KEYS.GASTOS, []);
  gastos.unshift({
    id: generarId(),
    categoria: estado.gastoCategoria,
    concepto,
    monto,
    fecha,
  });
  guardarStorage(KEYS.GASTOS, gastos);

  document.getElementById('gastoConcepto').value = '';
  document.getElementById('gastoMonto').value = '';
  renderGastosVista();
  mostrarToast('💸 Gasto registrado');
}

function renderGastosVista() {
  const gastos = leerStorage(KEYS.GASTOS, []);
  const hoy = hoyISO();
  const mesPref = hoy.slice(0, 7);

  const totalHoy = gastos.filter(g => g.fecha === hoy).reduce((s, g) => s + (parseFloat(g.monto) || 0), 0);
  const totalMes = gastos.filter(g => (g.fecha || '').startsWith(mesPref)).reduce((s, g) => s + (parseFloat(g.monto) || 0), 0);

  document.getElementById('gastoHoy').textContent = formatoMoneda(totalHoy);
  document.getElementById('gastoMes').textContent = formatoMoneda(totalMes);

  const lista = document.getElementById('listaGastos');
  if (!gastos.length) {
    lista.innerHTML = `<div class="empty-state">No hay gastos registrados.</div>`;
    return;
  }

  lista.innerHTML = gastos.map(g => `
    <div class="card historial-card">
      <div class="historial-top">
        <div>
          <strong>${escaparHTML(g.concepto)}</strong>
          <div style="font-size:11px;color:#666">${escaparHTML(g.categoria)} · ${escaparHTML(g.fecha)}</div>
        </div>
        <div style="font-weight:700;color:#e67e22">${formatoMoneda(g.monto)}</div>
      </div>
    </div>
  `).join('');
}

/* ─── CLIENTES ─── */
function renderClientesVista() {
  const clientes = leerStorage(KEYS.CLIENTES, []);
  const historial = leerStorage(KEYS.NOTAS, []).filter(n => !n.cancelada);
  const cont = document.getElementById('clientesLista');

  if (!clientes.length) {
    cont.innerHTML = `<div class="empty-state">Aún no tienes clientes guardados.</div>`;
    return;
  }

  cont.innerHTML = clientes.map(c => {
    const notasCli = historial.filter(n => (n.cliente?.nombre || '').trim().toLowerCase() === c.nombre.trim().toLowerCase());
    const comprado = notasCli.reduce((s, n) => s + obtenerTotalesNota(n).total, 0);
    return `
      <div class="card historial-card">
        <div class="historial-top">
          <div>
            <strong>${escaparHTML(c.nombre)}</strong>
            <div style="font-size:11px;color:#666">${escaparHTML(c.telefono || 'Sin teléfono')} ${c.direccion ? '· ' + escaparHTML(c.direccion) : ''}</div>
          </div>
          <div style="text-align:right">
            <div style="font-weight:700;color:#2B3A8F">${formatoMoneda(comprado)}</div>
            <div style="font-size:10px;color:#666">${notasCli.length} nota(s)</div>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

/* ═══════════════════════════════════════════════════════
   CENTRO DE REPORTES (4 PESTAÑAS: CORTE, FINANZAS, EXCEL, RESPALDO)
   ═══════════════════════════════════════════════════════ */
function cambiarTabReporte(tab) {
  estado.tabReporteActual = tab;
  document.querySelectorAll('.reporte-tab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });

  if (tab === 'corte') renderTabCorteCaja();
  else if (tab === 'finanzas') renderTabFinanzas();
  else if (tab === 'excel') renderTabExcel();
  else if (tab === 'respaldo') renderTabRespaldo();
}

function sumarPorMetodoCorte(ref, metodo, monto) {
  const m = parseFloat(monto) || 0;
  if (metodo === 'transferencia') ref.transferenciaVentas += m;
  else if (metodo === 'tarjeta') ref.tarjetaVentas += m;
  else ref.efectivoVentas += m;
}

function calcularDatosCorte(fechaCorte) {
  const historial = leerStorage(KEYS.NOTAS, []).filter(n => !n.cancelada);
  const gastos = leerStorage(KEYS.GASTOS, []);

  const res = {
    fechaCorte,
    notasCobradasDia: 0,
    efectivoVentas: 0,
    transferenciaVentas: 0,
    tarjetaVentas: 0,
    totalIngresosDia: 0,
    gastosDia: 0,
    efectivoNetoCaja: 0,
  };

  historial.forEach(n => {
    const fechaNota = n.fechaCobro || n.cliente?.fecha || '';
    const { total, anticipo } = obtenerTotalesNota(n);
    const tieneAbonos = Array.isArray(n.abonos) && n.abonos.length > 0;

    if (tieneAbonos) {
      n.abonos.forEach(a => {
        if (a.fecha === fechaCorte) {
          sumarPorMetodoCorte(res, a.metodo || n.metodoPago, a.monto);
        }
      });
      const sumaAbonos = n.abonos.reduce((s, a) => s + (parseFloat(a.monto) || 0), 0);
      if (n.cobrada && fechaNota === fechaCorte && total > sumaAbonos) {
        sumarPorMetodoCorte(res, n.metodoPago, total - sumaAbonos);
      }
      if (n.cobrada && fechaNota === fechaCorte) res.notasCobradasDia++;
    } else if (n.cobrada && fechaNota === fechaCorte) {
      res.notasCobradasDia++;
      sumarPorMetodoCorte(res, n.metodoPago, total);
    } else if (!n.cobrada && (n.cliente?.fecha === fechaCorte) && anticipo > 0) {
      sumarPorMetodoCorte(res, n.metodoPago, anticipo);
    }
  });

  res.gastosDia = gastos
    .filter(g => g.fecha === fechaCorte)
    .reduce((s, g) => s + (parseFloat(g.monto) || 0), 0);

  res.totalIngresosDia = res.efectivoVentas + res.transferenciaVentas + res.tarjetaVentas;
  res.efectivoNetoCaja = res.efectivoVentas - res.gastosDia;

  return res;
}

function cambiarFechaCorte(nuevaFecha) {
  estado.fechaCorte = nuevaFecha || hoyISO();
  renderTabCorteCaja();
}

function moverDiaCorte(delta) {
  estado.fechaCorte = sumarDiasISO(estado.fechaCorte || hoyISO(), delta);
  renderTabCorteCaja();
}

function imprimirCorte58mm() {
  const cfg = leerStorage(KEYS.CONFIG, { nombre: 'MI NEGOCIO' });
  const c = calcularDatosCorte(estado.fechaCorte || hoyISO());
  const ventana = window.open('', '_blank', 'width=320,height=540');
  if (!ventana) { window.print(); return; }

  ventana.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8" />
      <title>Corte de Caja ${c.fechaCorte}</title>
      <style>
        @page { margin: 0; size: 58mm auto; }
        body { font-family: 'Courier New', monospace; width: 54mm; margin: 0 auto; padding: 4mm 2mm; color: #000; font-size: 11px; }
        .center { text-align: center; }
        .line { border-top: 1px dashed #000; margin: 5px 0; }
        table { width: 100%; border-collapse: collapse; }
        td { padding: 2px 0; }
      </style>
    </head>
    <body>
      <div class="center">
        <strong style="font-size:13px">${escaparHTML(cfg.nombre || 'CORTE DE CAJA')}</strong><br/>
        <strong>CORTE DE CAJA DIARIO</strong><br/>
        <span>Fecha: ${c.fechaCorte}</span>
      </div>
      <div class="line"></div>
      <table>
        <tr><td>Notas liquidadas:</td><td style="text-align:right">${c.notasCobradasDia}</td></tr>
        <tr><td>Ing. Efectivo:</td><td style="text-align:right">${formatoMoneda(c.efectivoVentas)}</td></tr>
        <tr><td>Ing. Transferencia:</td><td style="text-align:right">${formatoMoneda(c.transferenciaVentas)}</td></tr>
        <tr><td>Ing. Tarjeta:</td><td style="text-align:right">${formatoMoneda(c.tarjetaVentas)}</td></tr>
        <tr><td><strong>TOTAL INGRESOS:</strong></td><td style="text-align:right"><strong>${formatoMoneda(c.totalIngresosDia)}</strong></td></tr>
      </table>
      <div class="line"></div>
      <table>
        <tr><td>Gastos del día:</td><td style="text-align:right">-${formatoMoneda(c.gastosDia)}</td></tr>
        <tr><td><strong>EFECTIVO EN CAJA:</strong></td><td style="text-align:right"><strong>${formatoMoneda(c.efectivoNetoCaja)}</strong></td></tr>
      </table>
      <div class="line"></div>
      <div class="center" style="font-size:10px;margin-top:8px">Firma de cierre:<br/><br/>______________________</div>
      <script>window.onload = function() { window.print(); setTimeout(() => window.close(), 400); };</script>
    </body>
    </html>
  `);
  ventana.document.close();
}

function compartirCorteWhatsApp() {
  const cfg = leerStorage(KEYS.CONFIG, { nombre: 'Mi Negocio' });
  const c = calcularDatosCorte(estado.fechaCorte || hoyISO());
  let txt = `*CORTE DE CAJA — ${cfg.nombre || 'Mi Negocio'}*\n`;
  txt += `📅 Fecha: *${c.fechaCorte}*\n\n`;
  txt += `💵 Efectivo recibido: ${formatoMoneda(c.efectivoVentas)}\n`;
  txt += `🏦 Transferencias: ${formatoMoneda(c.transferenciaVentas)}\n`;
  txt += `💳 Cobros con tarjeta: ${formatoMoneda(c.tarjetaVentas)}\n`;
  txt += `📈 Total ingresos día: *${formatoMoneda(c.totalIngresosDia)}*\n`;
  txt += `💸 Gastos del día: -${formatoMoneda(c.gastosDia)}\n\n`;
  txt += `✅ *EFECTIVO NETO EN CAJA: ${formatoMoneda(c.efectivoNetoCaja)}*`;
  window.open(`https://wa.me/?text=${encodeURIComponent(txt)}`, '_blank');
}

/* ─── PESTAÑA 1: CORTE DE CAJA DIARIO ─── */
function renderTabCorteCaja() {
  const corte = calcularDatosCorte(estado.fechaCorte || hoyISO());
  const esHoy = corte.fechaCorte === hoyISO();

  document.getElementById('reportesBody').innerHTML = `
    <div style="display:flex;flex-direction:column;gap:10px">
      <div class="reporte-fecha-nav">
        <button type="button" class="reporte-fecha-btn" onclick="moverDiaCorte(-1)" title="Día anterior">‹</button>
        <div style="display:flex;align-items:center;gap:6px">
          <input type="date" id="fechaCorteInput" class="reporte-fecha-input" value="${corte.fechaCorte}" onchange="cambiarFechaCorte(this.value)" />
          ${!esHoy ? `<button type="button" class="btn-outline-gray" onclick="cambiarFechaCorte('${hoyISO()}')">Hoy</button>` : ''}
        </div>
        <button type="button" class="reporte-fecha-btn" onclick="moverDiaCorte(1)" title="Día siguiente">›</button>
      </div>

      <div class="corte-caja-destacado">
        <span class="corte-caja-destacado-label">EFECTIVO NETO ESPERADO EN CAJA</span>
        <span class="corte-caja-destacado-monto">${formatoMoneda(corte.efectivoNetoCaja)}</span>
        <span class="corte-caja-destacado-sub">Efectivo recibido (${formatoMoneda(corte.efectivoVentas)}) − Gastos del día (${formatoMoneda(corte.gastosDia)})</span>
      </div>

      <div class="finanzas-resumen">
        <div class="finanza-kpi">
          <span class="finanza-kpi-label">💵 EFECTIVO</span>
          <span class="finanza-kpi-value" style="color:#27ae60">${formatoMoneda(corte.efectivoVentas)}</span>
        </div>
        <div class="finanza-kpi">
          <span class="finanza-kpi-label">🏦 TRANSFERENCIAS</span>
          <span class="finanza-kpi-value" style="color:#2B3A8F">${formatoMoneda(corte.transferenciaVentas)}</span>
        </div>
      </div>

      <div class="finanzas-resumen">
        <div class="finanza-kpi">
          <span class="finanza-kpi-label">💳 TARJETA</span>
          <span class="finanza-kpi-value" style="color:#8e44ad">${formatoMoneda(corte.tarjetaVentas)}</span>
        </div>
        <div class="finanza-kpi">
          <span class="finanza-kpi-label">💸 GASTOS DÍA</span>
          <span class="finanza-kpi-value" style="color:#e74c3c">-${formatoMoneda(corte.gastosDia)}</span>
        </div>
      </div>

      <div class="card" style="padding:12px 14px">
        <div class="total-row">
          <span class="total-label">TOTAL INGRESOS DEL DÍA (TODOS LOS MÉTODOS)</span>
          <span class="total-value" style="color:#2B3A8F">${formatoMoneda(corte.totalIngresosDia)}</span>
        </div>
      </div>

      <div class="historial-acciones">
        <button type="button" class="btn-cobrar" style="flex:1" onclick="imprimirCorte58mm()">🖨️ Imprimir Corte 58mm</button>
        <button type="button" class="btn-whatsapp" style="flex:1" onclick="compartirCorteWhatsApp()">📲 Enviar por WhatsApp</button>
      </div>
    </div>
  `;
}

/* ─── PESTAÑA 2: FINANZAS Y TOP PRODUCTOS ─── */
function renderTabFinanzas() {
  const historial = leerStorage(KEYS.NOTAS, []).filter(n => !n.cancelada);
  const gastos = leerStorage(KEYS.GASTOS, []);

  const cobradas = historial.filter(n => n.cobrada);
  const pendientes = historial.filter(n => !n.cobrada);

  const ventasCobradas = cobradas.reduce((s, n) => s + obtenerTotalesNota(n).total, 0);
  const abonosEnPendientes = pendientes.reduce((s, n) => s + obtenerTotalesNota(n).anticipo, 0);
  const porCobrar = pendientes.reduce((s, n) => s + obtenerTotalesNota(n).saldo, 0);
  const totalGastos = gastos.reduce((s, g) => s + (parseFloat(g.monto) || 0), 0);
  const ingresoReal = ventasCobradas + abonosEnPendientes;
  const utilidad = ingresoReal - totalGastos;

  // Top 5 productos más vendidos
  const prodMap = new Map();
  historial.forEach(n => {
    (n.productos || []).forEach(p => {
      const nombre = (p.nombre || '').trim();
      if (!nombre) return;
      const key = nombre.toLowerCase();
      const cant = parseFloat(p.cantidad) || 0;
      const imp = cant * (parseFloat(p.precioUnitario) || 0);
      if (!prodMap.has(key)) prodMap.set(key, { nombre, piezas: 0, total: 0 });
      const entry = prodMap.get(key);
      entry.piezas += cant;
      entry.total += imp;
    });
  });
  const topProds = Array.from(prodMap.values()).sort((a, b) => b.total - a.total).slice(0, 5);

  const topProdsHTML = topProds.length
    ? topProds.map((p, i) => `
        <div class="total-row" style="padding:9px 14px;border-bottom:1px solid #f0f1f5">
          <div>
            <strong style="font-size:13px">${i + 1}. ${escaparHTML(p.nombre)}</strong>
            <div style="font-size:11px;color:#777">${p.piezas} pieza(s) vendida(s)</div>
          </div>
          <strong style="color:#2B3A8F">${formatoMoneda(p.total)}</strong>
        </div>
      `).join('')
    : `<div style="padding:16px;text-align:center;font-size:12px;color:#888">Aún no hay productos vendidos.</div>`;

  // Gastos por categoría
  const catMap = new Map();
  gastos.forEach(g => {
    const cat = g.categoria || '📋 Otros';
    catMap.set(cat, (catMap.get(cat) || 0) + (parseFloat(g.monto) || 0));
  });
  const gastosCatHTML = catMap.size
    ? Array.from(catMap.entries()).map(([cat, monto]) => `
        <div class="total-row" style="padding:9px 14px;border-bottom:1px solid #f0f1f5">
          <span class="total-label">${escaparHTML(cat)}</span>
          <strong style="color:#e67e22">${formatoMoneda(monto)}</strong>
        </div>
      `).join('')
    : `<div style="padding:16px;text-align:center;font-size:12px;color:#888">Sin gastos registrados.</div>`;

  document.getElementById('reportesBody').innerHTML = `
    <div style="display:flex;flex-direction:column;gap:10px">
      <div class="finanzas-resumen">
        <div class="finanza-kpi">
          <span class="finanza-kpi-label">INGRESO COBRADO</span>
          <span class="finanza-kpi-value" style="color:#27ae60">${formatoMoneda(ingresoReal)}</span>
        </div>
        <div class="finanza-kpi">
          <span class="finanza-kpi-label">POR COBRAR</span>
          <span class="finanza-kpi-value" style="color:#e67e22">${formatoMoneda(porCobrar)}</span>
        </div>
      </div>

      <div class="finanzas-resumen">
        <div class="finanza-kpi">
          <span class="finanza-kpi-label">GASTOS TOTALES</span>
          <span class="finanza-kpi-value" style="color:#e74c3c">${formatoMoneda(totalGastos)}</span>
        </div>
        <div class="finanza-kpi">
          <span class="finanza-kpi-label">UTILIDAD NETA</span>
          <span class="finanza-kpi-value" style="color:${utilidad >= 0 ? '#2B3A8F' : '#e74c3c'}">${formatoMoneda(utilidad)}</span>
        </div>
      </div>

      <div class="card">
        <div class="seccion-header">
          <span class="seccion-icon">🏆</span>
          <span class="seccion-title">TOP 5 PRODUCTOS MÁS VENDIDOS</span>
        </div>
        <div>${topProdsHTML}</div>
      </div>

      <div class="card">
        <div class="seccion-header" style="background:#e67e22">
          <span class="seccion-icon">💸</span>
          <span class="seccion-title">GASTOS POR CATEGORÍA</span>
        </div>
        <div>${gastosCatHTML}</div>
      </div>
    </div>
  `;
}

/* ─── PESTAÑA 3: EXPORTAR A EXCEL / CSV ─── */
function escaparCSV(valor) {
  const s = String(valor ?? '').replace(/"/g, '""');
  return `"${s}"`;
}

function descargarArchivoCSV(nombreArchivo, filas) {
  const contenido = '\uFEFF' + filas.map(f => f.map(escaparCSV).join(',')).join('\r\n');
  const blob = new Blob([contenido], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombreArchivo;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  mostrarToast(`📑 Descargado: ${nombreArchivo}`);
}

function exportarVentasCSV() {
  const historial = leerStorage(KEYS.NOTAS, []);
  if (!historial.length) {
    mostrarToast('⚠️ No hay notas para exportar');
    return;
  }
  const filas = [
    ['Folio', 'Fecha', 'Cliente', 'Teléfono', 'Vendedor', 'Subtotal', 'IVA', 'Total', 'Abonado', 'Saldo', 'Método de Pago', 'IVA Activo', 'Facturada', 'Estado']
  ];
  historial.forEach(n => {
    const { subtotal, iva, total, anticipo, saldo } = obtenerTotalesNota(n);
    const est = n.cancelada ? 'Cancelada' : (n.cobrada ? 'Cobrada' : 'Por Cobrar');
    filas.push([
      formatoFolio(n.numero),
      n.cliente?.fecha || '',
      n.cliente?.nombre || 'Público general',
      n.cliente?.telefono || '',
      n.cliente?.vendedor || '',
      subtotal.toFixed(2),
      iva.toFixed(2),
      total.toFixed(2),
      anticipo.toFixed(2),
      saldo.toFixed(2),
      nombreMetodoPago(n.metodoPago),
      n.ivaActivo ? 'Sí' : 'No',
      n.facturada ? 'Sí' : 'No',
      est
    ]);
  });
  descargarArchivoCSV(`Ventas_${hoyISO()}.csv`, filas);
}

function exportarInventarioCSV() {
  const catalogo = leerStorage(KEYS.CATALOGO, []);
  if (!catalogo.length) {
    mostrarToast('⚠️ No hay productos en inventario');
    return;
  }
  const filas = [
    ['Clave', 'Producto', 'Precio Unitario', 'Stock Actual', 'Stock Mínimo', 'Valor en Inventario']
  ];
  catalogo.forEach(c => {
    const stock = parseFloat(c.stock) || 0;
    const precio = parseFloat(c.precioUnitario) || 0;
    filas.push([
      c.codigo || '',
      c.nombre || '',
      precio.toFixed(2),
      stock,
      c.minimo ?? 5,
      (stock * precio).toFixed(2)
    ]);
  });
  descargarArchivoCSV(`Inventario_${hoyISO()}.csv`, filas);
}

function exportarGastosCSV() {
  const gastos = leerStorage(KEYS.GASTOS, []);
  if (!gastos.length) {
    mostrarToast('⚠️ No hay gastos para exportar');
    return;
  }
  const filas = [
    ['Fecha', 'Categoría', 'Concepto', 'Monto']
  ];
  gastos.forEach(g => {
    filas.push([
      g.fecha || '',
      g.categoria || '',
      g.concepto || '',
      (parseFloat(g.monto) || 0).toFixed(2)
    ]);
  });
  descargarArchivoCSV(`Gastos_${hoyISO()}.csv`, filas);
}

function renderTabExcel() {
  const totalNotas = leerStorage(KEYS.NOTAS, []).length;
  const totalProds = leerStorage(KEYS.CATALOGO, []).length;
  const totalGastos = leerStorage(KEYS.GASTOS, []).length;

  document.getElementById('reportesBody').innerHTML = `
    <div style="display:flex;flex-direction:column;gap:12px">
      <div class="card">
        <div class="seccion-header" style="background:#27ae60">
          <span class="seccion-icon">📑</span>
          <span class="seccion-title">EXPORTAR REPORTES A EXCEL (.CSV)</span>
        </div>
        <div class="seccion-body" style="gap:12px">
          <p style="font-size:12px;color:#555;line-height:1.4">
            Descarga tus tablas listas para abrir directamente en <strong>Microsoft Excel</strong>, <strong>Numbers (iPhone)</strong> o <strong>Google Sheets</strong>.
          </p>

          <button type="button" class="btn-cobrar" onclick="exportarVentasCSV()">
            📊 Descargar Reporte de Ventas (${totalNotas} notas)
          </button>

          <button type="button" class="btn-cobrar" style="background:#27ae60" onclick="exportarInventarioCSV()">
            📦 Descargar Inventario Actual (${totalProds} productos)
          </button>

          <button type="button" class="btn-por-cobrar" onclick="exportarGastosCSV()">
            💸 Descargar Historial de Gastos (${totalGastos} registros)
          </button>
        </div>
      </div>
    </div>
  `;
}

/* ─── PESTAÑA 4: RESPALDO Y RESTAURACIÓN (.JSON) ─── */
function descargarRespaldoJSON() {
  const paquete = {
    app: 'NotaDeRemisionPWA',
    version: 1,
    exportadoEn: new Date().toISOString(),
    datos: {
      notas: leerStorage(KEYS.NOTAS, []),
      catalogo: leerStorage(KEYS.CATALOGO, []),
      clientes: leerStorage(KEYS.CLIENTES, []),
      gastos: leerStorage(KEYS.GASTOS, []),
      config: leerStorage(KEYS.CONFIG, {}),
    }
  };

  const jsonStr = JSON.stringify(paquete, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Respaldo_NotaRemision_${hoyISO()}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  mostrarToast('💾 Respaldo descargado correctamente ✓');
}

function restaurarRespaldoJSON(inputEl) {
  const file = inputEl.files && inputEl.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      const parsed = JSON.parse(e.target.result);
      const datos = parsed && parsed.datos ? parsed.datos : parsed;

      if (!datos || (!Array.isArray(datos.notas) && !Array.isArray(datos.catalogo))) {
        mostrarToast('⚠️ El archivo no es un respaldo válido');
        inputEl.value = '';
        return;
      }

      const ok = confirm(
        `¿Restaurar esta copia de seguridad?\n\n` +
        `• Notas: ${(datos.notas || []).length}\n` +
        `• Productos: ${(datos.catalogo || []).length}\n` +
        `• Clientes: ${(datos.clientes || []).length}\n` +
        `• Gastos: ${(datos.gastos || []).length}\n\n` +
        `Esto reemplazará los datos actuales en este dispositivo.`
      );

      if (!ok) {
        inputEl.value = '';
        return;
      }

      if (Array.isArray(datos.notas)) guardarStorage(KEYS.NOTAS, datos.notas);
      if (Array.isArray(datos.catalogo)) guardarStorage(KEYS.CATALOGO, datos.catalogo);
      if (Array.isArray(datos.clientes)) guardarStorage(KEYS.CLIENTES, datos.clientes);
      if (Array.isArray(datos.gastos)) guardarStorage(KEYS.GASTOS, datos.gastos);
      if (datos.config && typeof datos.config === 'object') guardarStorage(KEYS.CONFIG, datos.config);

      localStorage.removeItem(KEYS.BORRADOR);
      mostrarToast('✅ Datos restaurados. Recargando...');
      setTimeout(() => location.reload(), 900);
    } catch (err) {
      mostrarToast('⚠️ Error al leer el archivo JSON');
      inputEl.value = '';
    }
  };
  reader.readAsText(file);
}

function renderTabRespaldo() {
  const nNotas = leerStorage(KEYS.NOTAS, []).length;
  const nProds = leerStorage(KEYS.CATALOGO, []).length;
  const nClientes = leerStorage(KEYS.CLIENTES, []).length;
  const nGastos = leerStorage(KEYS.GASTOS, []).length;

  document.getElementById('reportesBody').innerHTML = `
    <div style="display:flex;flex-direction:column;gap:12px">
      <div class="card">
        <div class="seccion-header">
          <span class="seccion-icon">💾</span>
          <span class="seccion-title">COPIA DE SEGURIDAD COMPLETA</span>
        </div>
        <div class="seccion-body" style="gap:10px">
          <p style="font-size:12px;color:#555;line-height:1.45">
            Guarda una copia completa de tu negocio en un archivo <strong>.json</strong> (puedes enviártelo por WhatsApp o guardarlo en iCloud / Google Drive).
          </p>

          <div style="background:#F4F6FA;padding:10px 12px;border-radius:9px;font-size:12px;color:#333;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px">
            <span>🧾 Notas: <strong>${nNotas}</strong></span>
            <span>📦 Productos: <strong>${nProds}</strong></span>
            <span>👥 Clientes: <strong>${nClientes}</strong></span>
            <span>💸 Gastos: <strong>${nGastos}</strong></span>
          </div>

          <button type="button" class="btn-cobrar" onclick="descargarRespaldoJSON()">
            ⬇️ Descargar Respaldo Completo (.json)
          </button>
        </div>
      </div>

      <div class="card">
        <div class="seccion-header" style="background:#e67e22">
          <span class="seccion-icon">📥</span>
          <span class="seccion-title">RESTAURAR COPIA DE SEGURIDAD</span>
        </div>
        <div class="seccion-body" style="gap:10px">
          <p style="font-size:12px;color:#555;line-height:1.45">
            Si cambiaste de teléfono o limpiaste el navegador, selecciona tu archivo <strong>.json</strong> guardado para recuperar toda tu información.
          </p>

          <label class="file-upload-label">
            📂 Seleccionar archivo de respaldo (.json)
            <input type="file" accept=".json,application/json" style="display:none" onchange="restaurarRespaldoJSON(this)" />
          </label>
        </div>
      </div>
    </div>
  `;
}

/* ─── CONFIGURACIÓN ─── */
function guardarConfig() {
  const cfg = {
    nombre: document.getElementById('configNombre').value.trim(),
    mensaje: document.getElementById('configMensaje').value.trim() || 'Gracias por su compra.',
    folioInicial: parseInt(document.getElementById('configFolio').value, 10) || 1,
    logoUrl: document.getElementById('configLogoUrl').value.trim(),
  };
  guardarStorage(KEYS.CONFIG, cfg);
  aplicarConfigVisual();
  mostrarToast('⚙️ Configuración guardada');
}

function confirmarReinicioTotal() {
  if (!confirm('¿Estás seguro de borrar TODAS las notas, inventario, clientes y gastos de este dispositivo?')) return;
  Object.values(KEYS).forEach(k => localStorage.removeItem(k));
  location.reload();
}
