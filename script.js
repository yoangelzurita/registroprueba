document.addEventListener('DOMContentLoaded', () => {

    // --- 1. CONFIGURACIÓN ---
    const AÑOS = ['1er Año', '2do Año', '3er Año', '4to Año', '5to Año'];
    const SECCIONES = ['A', 'B', 'C', 'D'];
    const DB_KEY = 'coordinacionDB_v15'; // Nueva versión limpia
    let localCache = {}; 
    
    let appState = { 
        currentYear: AÑOS[0], 
        currentSection: SECCIONES[0],
        currentMateriaCarga: '',
        isLoggedIn: false
    };

    const MATERIAS = [
        'Castellano', 'Educacion Fisica', 'Biologia', 
        'Geografia Historia y Ciudadania', 'Fisica', 'GCRP', 
        'Formacion para la Soberania Nacional', 'Idioma', 'Quimica', 
        'Matematica', 'Orientacion y Convivencia'
    ];
    const MATERIAS_LITERALES = ['GCRP', 'Orientacion y Convivencia'];
    
    // --- 2. BASE DE DATOS (Simulación) ---
    function loadDB_FirebaseSim() {
        const dbJSON = localStorage.getItem(DB_KEY);
        const db = dbJSON ? JSON.parse(dbJSON) : {};
        if (!db.Años) db.Años = {};
        AÑOS.forEach(year => {
            const yearKey = year.replace(' ', '');
            if (!db.Años[yearKey]) db.Años[yearKey] = { Secciones: {} };
            SECCIONES.forEach(section => {
                if (!db.Años[yearKey].Secciones[section]) {
                    db.Años[yearKey].Secciones[section] = {
                        roster: [], calculo_notas: {}, 
                        profesor_data: { notas_intermedias: {}, comportamiento: {} } 
                    };
                }
            });
        });
        localCache = db;
        return localCache;
    }

    function saveDB_FirebaseSim(db) {
        try {
            localStorage.setItem(DB_KEY, JSON.stringify(db));
            localCache = db;
        } catch (e) { showToast('Error al guardar: Memoria llena', 'error'); }
    }

    function getSectionData(db, year, section) {
        const yearKey = year.replace(' ', '');
        if (!db.Años[yearKey] || !db.Años[yearKey].Secciones[section]) {
            loadDB_FirebaseSim(); return db.Años[yearKey].Secciones[section];
        }
        return db.Años[yearKey].Secciones[section];
    }
    
    function isCedulaUnique(db, cedula) {
        if (!cedula) return true;
        for (const y of Object.keys(db.Años)) {
            for (const s of Object.keys(db.Años[y].Secciones)) {
                if (db.Años[y].Secciones[s].roster.some(st => st.cedula === cedula)) return false;
            }
        }
        return true; 
    }

    // --- 3. UTILIDADES ---
    function showToast(message, type = 'success') {
        const container = document.getElementById('toast-container');
        const toast = document.createElement('div');
        toast.className = `toast ${type === 'error' ? 'toast-error' : type === 'warning' ? 'toast-warning' : type === 'info' ? 'toast-info' : ''}`;
        toast.textContent = message;
        container.appendChild(toast);
        setTimeout(() => toast.classList.add('show'), 10);
        setTimeout(() => { toast.classList.remove('show'); setTimeout(() => container.removeChild(toast), 300); }, 3000);
    }

    function calculateAge(birthDateString) {
        if (!birthDateString) return 'N/A';
        const birthDate = new Date(birthDateString);
        const today = new Date();
        let age = today.getFullYear() - birthDate.getFullYear();
        if (today.getMonth() < birthDate.getMonth() || (today.getMonth() === birthDate.getMonth() && today.getDate() < birthDate.getDate())) age--;
        return age;
    }

    // Lógica de Redondeo (19.6 -> 20)
    function roundGrade(avg) {
        if (avg >= 19.60) return 20;
        if (avg >= 19.00) return 19;
        return Math.round(avg);
    }

    // Cálculo de Nota Final con Beneficio
    function getFinalGrade(materia, studentId, record, comportamientoData) {
        if (!record) return { nota: "N/A", class: "" };
        if (MATERIAS_LITERALES.includes(materia)) {
            return { nota: record.p3 || "N/A", class: "boletin-nota-lit" };
        } 

        let p1 = parseFloat(record.p1) || 0, p2 = parseFloat(record.p2) || 0, p3 = parseFloat(record.p3) || 0;
        const studentComportamiento = comportamientoData[studentId] || 'regular';

        // Beneficio +1 al menor
        if (studentComportamiento === 'bueno') {
            let notas = [p1, p2, p3];
            let minVal = 21, minIdx = -1;
            notas.forEach((n, i) => { if(n < minVal) { minVal = n; minIdx = i; } });
            if (minIdx !== -1 && notas[minIdx] < 20) notas[minIdx] = Math.min(20, notas[minIdx] + 1);
            [p1, p2, p3] = notas;
        }

        const avg = (p1 + p2 + p3) / 3;
        return { nota: roundGrade(avg), class: "boletin-nota-num" };
    }

    // --- 4. RENDERIZADO ---
    function renderApp() {
        if (!appState.isLoggedIn) return;
        renderNavigation();
        renderContentView();
    }

    function renderNavigation() {
        const navVertical = document.getElementById('nav-vertical');
        const navSections = document.getElementById('nav-sections-container');
        
        navVertical.innerHTML = '<h2>Años</h2>';
        navSections.innerHTML = '';
        
        AÑOS.forEach(year => {
            const btn = document.createElement('button');
            btn.className = 'btn-nav-vertical'; btn.textContent = year;
            btn.dataset.year = year;
            if (year === appState.currentYear) btn.classList.add('active');
            navVertical.appendChild(btn);
        });
        
        const shortYear = appState.currentYear.charAt(0);
        SECCIONES.forEach(section => {
            const btn = document.createElement('button');
            btn.className = 'btn-nav-horizontal'; btn.textContent = `${shortYear} - ${section}`; 
            btn.dataset.section = section;
            if (section === appState.currentSection) btn.classList.add('active');
            navSections.appendChild(btn);
        });
    }

    function renderContentView() {
        // Reset Forms
        document.getElementById('formCalculoNotas').reset();
        document.getElementById('calculo-grade-inputs').innerHTML = '';
        
        const { currentYear, currentSection } = appState;
        const db = loadDB_FirebaseSim();
        const sectionData = getSectionData(db, currentYear, currentSection);

        document.getElementById('titulo-principal-seccion').textContent = `Coordinación: ${currentYear} - Sección "${currentSection}"`;
        
        renderRoster(sectionData.roster);
        renderCargaDatos(sectionData);
        renderCalculoForm(sectionData.roster);
        renderBoletin(sectionData.roster, sectionData.calculo_notas, sectionData.profesor_data.comportamiento);
    }

    // Panel Estudiantes
    function renderRoster(roster) {
        const tbody = document.getElementById('tabla-lista-estudiantes').querySelector('tbody');
        tbody.innerHTML = '';
        if (roster.length === 0) { tbody.innerHTML = '<tr><td colspan="6">No hay estudiantes.</td></tr>'; return; }
        roster.forEach(s => {
            const tr = document.createElement('tr');
            tr.innerHTML = `<td>${s.nombre}</td><td>${s.cedula || 'N/A'}</td><td>${s.genero}</td><td>${s.nacimiento}</td><td>${calculateAge(s.nacimiento)}</td>
            <td><button class="btn-rojo btn-del-est" data-id="${s.id}">Eliminar</button></td>`;
            tbody.appendChild(tr);
        });
    }

    // Panel Carga de Datos (Notas/Conducta)
    function renderCargaDatos(sectionData) {
        const select = document.getElementById('carga-materia-select');
        if (select.options.length === 0) {
            select.innerHTML = '<option value="">-- Seleccione Materia --</option>';
            MATERIAS.forEach(m => select.innerHTML += `<option value="${m}">${m}</option>`);
        }
        // Si hay materia seleccionada, manténla, si no, usa la primera válida o nada
        if (appState.currentMateriaCarga) select.value = appState.currentMateriaCarga;

        const subject = select.value;
        const roster = sectionData.roster;

        // Render Notas
        const notasBody = document.getElementById('carga-notas-tbody');
        notasBody.innerHTML = '';
        document.getElementById('carga-notas-titulo').textContent = subject ? `Notas Parciales: ${subject}` : 'Seleccione una materia';
        
        if (subject && roster.length > 0) {
            const notasMateria = sectionData.profesor_data.notas_intermedias[subject] || {};
            roster.forEach(s => {
                const n = notasMateria[s.id] || {n1:'', n2:'', n3:''};
                const tr = document.createElement('tr'); tr.dataset.sid = s.id;
                tr.innerHTML = `<td>${s.nombre}</td>
                <td><input type="number" class="in-n1" value="${n.n1}" min="0" max="20" step="0.1"></td>
                <td><input type="number" class="in-n2" value="${n.n2}" min="0" max="20" step="0.1"></td>
                <td><input type="number" class="in-n3" value="${n.n3}" min="0" max="20" step="0.1"></td>`;
                notasBody.appendChild(tr);
            });
        } else if (!subject) {
            notasBody.innerHTML = '<tr><td colspan="4">Seleccione una materia arriba.</td></tr>';
        } else {
            notasBody.innerHTML = '<tr><td colspan="4">No hay estudiantes.</td></tr>';
        }

        // Render Comportamiento
        const compHead = document.getElementById('carga-comportamiento-thead');
        const compBody = document.getElementById('carga-comportamiento-tbody');
        compHead.innerHTML = `<tr><th>Estudiante</th><th>Conducta</th></tr>`;
        compBody.innerHTML = '';
        if (roster.length > 0) {
            const compData = sectionData.profesor_data.comportamiento;
            roster.forEach(s => {
                const st = compData[s.id] || 'regular'; // Default a regular si no hay datos
                const tr = document.createElement('tr'); tr.dataset.sid = s.id;
                tr.innerHTML = `<td>${s.nombre}</td><td><div class="comportamiento-radio-group">
                    <label><input type="radio" name="comp-${s.id}" value="bueno" ${st==='bueno'?'checked':''}> Bueno</label>
                    <label><input type="radio" name="comp-${s.id}" value="regular" ${st==='regular'?'checked':''}> Regular</label>
                    <label><input type="radio" name="comp-${s.id}" value="malo" ${st==='malo'?'checked':''}> Malo</label>
                </div></td>`;
                compBody.appendChild(tr);
            });
        } else {
            compBody.innerHTML = '<tr><td colspan="2">No hay estudiantes.</td></tr>';
        }
    }

    // Panel Calculo
    function renderCalculoForm(roster) {
        const selEst = document.getElementById('select-estudiante-calculo');
        const selMat = document.getElementById('select-materia-calculo');
        
        selEst.innerHTML = '<option value="">-- Estudiante --</option>';
        roster.forEach(s => selEst.innerHTML += `<option value="${s.id}">${s.nombre}</option>`);

        selMat.innerHTML = '<option value="">-- Materia --</option>';
        MATERIAS.forEach(m => selMat.innerHTML += `<option value="${m}">${m}</option>`);
    }

    // Panel Boletin
    function renderBoletin(roster, grades, behavior) {
        const cont = document.getElementById('contenedor-boletines');
        cont.innerHTML = '';
        if (roster.length === 0) { cont.innerHTML = '<p>Sin estudiantes.</p>'; return; }
        
        roster.forEach(s => {
            const card = document.createElement('div'); card.className = 'boletin-estudiante tarjeta';
            const sGrades = grades[s.id] || {};
            let sum = 0, count = 0, rows = '';

            MATERIAS.forEach(m => {
                const res = getFinalGrade(m, s.id, sGrades[m], behavior);
                if (res.class === 'boletin-nota-num' && res.nota !== 'N/A') { sum += parseFloat(res.nota); count++; }
                rows += `<tr><td>${m}</td><td class="${res.class}">${res.nota}</td></tr>`;
            });

            const avg = count > 0 ? (sum/count).toFixed(2) : '0.00';
            const cond = behavior[s.id] || 'N/A';

            card.innerHTML = `
                <div class="boletin-header"><h3>${s.nombre}</h3><span>Conducta: <strong>${cond.toUpperCase()}</strong></span><span class="boletin-promedio-general">Promedio: ${avg}</span></div>
                <div class="table-container"><table class="responsive-table boletin-tabla"><thead><tr><th>Materia</th><th>Definitiva</th></tr></thead><tbody>${rows}</tbody></table></div>
            `;
            cont.appendChild(card);
        });
    }

    // --- 5. EVENTOS ---
    function setupEvents() {
        // Login
        document.getElementById('login-form').addEventListener('submit', e => {
            e.preventDefault();
            const u = document.getElementById('login-username').value;
            const p = document.getElementById('login-password').value;
            // Credenciales universales de Coordinador
            if (u === 'adminregistro' && p === 'adminregistro123') {
                appState.isLoggedIn = true;
                document.getElementById('login-screen').style.display = 'none';
                document.getElementById('app-layout').style.display = 'flex';
                document.getElementById('nav-toggle-btn').style.display = window.innerWidth <= 767 ? 'block' : 'none';
                renderApp();
                showToast('Bienvenido Coordinador');
            } else {
                document.getElementById('login-error-message').style.display = 'block';
            }
        });

        // Logout
        document.getElementById('btn-logout').addEventListener('click', () => {
            appState.isLoggedIn = false;
            document.getElementById('app-layout').style.display = 'none';
            document.getElementById('login-screen').style.display = 'flex';
            document.getElementById('login-form').reset();
            document.getElementById('nav-toggle-btn').style.display = 'none';
        });

        // Navegación Año
        document.getElementById('nav-vertical').addEventListener('click', e => {
            if (e.target.classList.contains('btn-nav-vertical')) {
                appState.currentYear = e.target.dataset.year; renderApp();
                if (window.innerWidth <= 767) document.getElementById('nav-vertical').classList.remove('active');
            }
        });
        // Navegación Sección
        document.getElementById('nav-sections-container').addEventListener('click', e => {
            if (e.target.classList.contains('btn-nav-horizontal')) {
                appState.currentSection = e.target.dataset.section; renderApp();
            }
        });
        // Toggle Navegación Móvil
        document.getElementById('nav-toggle-btn').addEventListener('click', () => {
            document.getElementById('nav-vertical').classList.toggle('active');
        });

        // Tabs Principales
        document.querySelector('.content-tabs').addEventListener('click', e => {
            if (e.target.classList.contains('tab-button')) {
                document.querySelectorAll('.content-pane').forEach(p => p.classList.remove('active'));
                document.querySelectorAll('.tab-button').forEach(b => b.classList.remove('active'));
                document.getElementById(e.target.dataset.pane).classList.add('active');
                e.target.classList.add('active');
                if (e.target.dataset.pane === 'pane-boletin') renderApp(); // Refrescar cálculos
            }
        });

        // Tabs Carga Datos
        document.querySelector('.carga-sub-tabs').addEventListener('click', e => {
            if (e.target.classList.contains('carga-sub-tab')) {
                document.querySelectorAll('.carga-pane').forEach(p => p.style.display = 'none');
                document.querySelectorAll('.carga-sub-tab').forEach(b => b.classList.remove('active'));
                document.getElementById(e.target.dataset.pane).style.display = 'block';
                e.target.classList.add('active');
            }
        });

        // --- ACCIONES DE DATOS ---

        // Agregar Estudiante
        document.getElementById('form-agregar-estudiante').addEventListener('submit', e => {
            e.preventDefault();
            const n = document.getElementById('input-nombre-estudiante').value.trim();
            const c = document.getElementById('input-cedula-estudiante').value.trim();
            
            if (c && !isCedulaUnique(localCache, c)) { showToast('Cédula repetida', 'error'); return; }
            if (!n || !document.getElementById('input-nacimiento-estudiante').value) { showToast('Faltan datos obligatorios', 'error'); return; }
            
            const db = localCache;
            const sec = getSectionData(db, appState.currentYear, appState.currentSection);
            sec.roster.push({
                id: Date.now().toString(), nombre: n, cedula: c,
                genero: document.getElementById('select-genero-estudiante').value,
                nacimiento: document.getElementById('input-nacimiento-estudiante').value
            });
            saveDB_FirebaseSim(db); renderContentView(); e.target.reset(); showToast('Estudiante agregado');
        });

        // Eliminar Estudiante
        document.getElementById('tabla-lista-estudiantes').addEventListener('click', e => {
            if (e.target.classList.contains('btn-del-est') && confirm('¿Eliminar? Se borrarán todas sus notas y conducta.')) {
                const id = e.target.dataset.id;
                const db = localCache;
                const sec = getSectionData(db, appState.currentYear, appState.currentSection);
                sec.roster = sec.roster.filter(s => s.id !== id);
                // Limpiar datos huérfanos
                delete sec.calculo_notas[id];
                delete sec.profesor_data.comportamiento[id];
                Object.keys(sec.profesor_data.notas_intermedias).forEach(materia => {
                    if (sec.profesor_data.notas_intermedias[materia]) delete sec.profesor_data.notas_intermedias[materia][id];
                });

                saveDB_FirebaseSim(db); renderContentView(); showToast('Estudiante eliminado');
            }
        });

        // Cambio Materia en Carga
        document.getElementById('carga-materia-select').addEventListener('change', e => {
            appState.currentMateriaCarga = e.target.value;
            renderCargaDatos(getSectionData(localCache, appState.currentYear, appState.currentSection));
        });

        // Guardar Notas Parciales
        document.getElementById('btn-guardar-notas-parciales').addEventListener('click', (e) => {
            const sub = appState.currentMateriaCarga;
            if (!sub) { showToast('Seleccione materia', 'warning'); return; }
            const db = localCache;
            const sec = getSectionData(db, appState.currentYear, appState.currentSection);
            
            if (!sec.profesor_data.notas_intermedias[sub]) sec.profesor_data.notas_intermedias[sub] = {};
            document.querySelectorAll('#carga-notas-tbody tr').forEach(tr => {
                sec.profesor_data.notas_intermedias[sub][tr.dataset.sid] = {
                    n1: tr.querySelector('.in-n1').value,
                    n2: tr.querySelector('.in-n2').value,
                    n3: tr.querySelector('.in-n3').value
                };
            });
            saveDB_FirebaseSim(db); 
            const btn = e.target;
            const originalText = btn.textContent;
            btn.textContent = 'Guardado!';
            btn.disabled = true;
            setTimeout(() => { btn.textContent = originalText; btn.disabled = false; }, 1500);
            showToast('Parciales guardados');
        });

        // Guardar Comportamiento
        document.getElementById('btn-guardar-comportamiento').addEventListener('click', (e) => {
            const db = localCache;
            const sec = getSectionData(db, appState.currentYear, appState.currentSection);
            document.querySelectorAll('#carga-comportamiento-tbody tr').forEach(tr => {
                const checked = tr.querySelector(`input[name="comp-${tr.dataset.sid}"]:checked`);
                if (checked) sec.profesor_data.comportamiento[tr.dataset.sid] = checked.value;
            });
            saveDB_FirebaseSim(db); 
            const btn = e.target;
            const originalText = btn.textContent;
            btn.textContent = 'Guardado!';
            btn.disabled = true;
            setTimeout(() => { btn.textContent = originalText; btn.disabled = false; }, 1500);
            showToast('Comportamiento guardado');
        });

        // Cargar Inputs Calculo
        document.getElementById('select-materia-calculo').addEventListener('change', e => {
            const m = e.target.value;
            const div = document.getElementById('calculo-grade-inputs');
            div.innerHTML = '';
            if(!m) return;
            const isLit = MATERIAS_LITERALES.includes(m);
            ['P1', 'P2', 'P3'].forEach((l, i) => {
                let inp = isLit 
                    ? `<select id="cp${i+1}"><option value="">-</option><option value="A">A</option><option value="B">B</option><option value="C">C</option><option value="D">D</option><option value="E">E</option></select>`
                    : `<input type="number" id="cp${i+1}" step="0.1" min="0" max="20">`;
                div.innerHTML += `<div class="form-grupo"><label>${l}</label>${inp}</div>`;
            });
        });

        // Boton Cargar Parciales a Finales
        document.getElementById('btnCargarNotas').addEventListener('click', () => {
            const sid = document.getElementById('select-estudiante-calculo').value;
            const mat = document.getElementById('select-materia-calculo').value;
            if (!sid || !mat) return showToast('Seleccione estudiante y materia.', 'warning');
            
            const db = localCache;
            const sec = getSectionData(db, appState.currentYear, appState.currentSection);
            const n = (sec.profesor_data.notas_intermedias[mat] || {})[sid];
            
            if (n) {
                // Si la materia es literal, no cargues números
                const isLit = MATERIAS_LITERALES.includes(mat);
                document.getElementById('cp1').value = isLit ? n.n1 : (parseFloat(n.n1) || '');
                document.getElementById('cp2').value = isLit ? n.n2 : (parseFloat(n.n2) || '');
                document.getElementById('cp3').value = isLit ? n.n3 : (parseFloat(n.n3) || '');
                showToast('Datos cargados');
            } else showToast('No hay parciales para esta materia.', 'info');
        });

        // Guardar Definitivas
        document.getElementById('formCalculoNotas').addEventListener('submit', e => {
            e.preventDefault();
            const sid = document.getElementById('select-estudiante-calculo').value;
            const mat = document.getElementById('select-materia-calculo').value;
            if (!sid || !mat || !document.getElementById('cp1')) return showToast('Faltan datos.', 'error');

            const db = localCache;
            const sec = getSectionData(db, appState.currentYear, appState.currentSection);
            if (!sec.calculo_notas[sid]) sec.calculo_notas[sid] = {};
            
            sec.calculo_notas[sid][mat] = {
                p1: document.getElementById('cp1').value,
                p2: document.getElementById('cp2').value,
                p3: document.getElementById('cp3').value
            };
            saveDB_FirebaseSim(db);
            
            const btn = document.getElementById('btnGuardarCalculo');
            const originalText = btn.textContent;
            btn.textContent = '¡Guardado!';
            btn.disabled = true;
            setTimeout(() => { btn.textContent = originalText; btn.disabled = false; }, 1500);

            // Se refresca el boletín para ver el cambio reflejado
            renderBoletin(sec.roster, sec.calculo_notas, sec.profesor_data.comportamiento);

            document.getElementById('formCalculoNotas').reset();
            document.getElementById('calculo-grade-inputs').innerHTML = '';
            showToast('Nota Definitiva Generada');
        });

        // Manejo de Resizing para el botón móvil
        window.addEventListener('resize', () => {
            const toggleBtn = document.getElementById('nav-toggle-btn');
            if (document.getElementById('app-layout').style.display === 'flex') {
                toggleBtn.style.display = window.innerWidth <= 767 ? 'block' : 'none';
                if (window.innerWidth > 767) {
                    document.getElementById('nav-vertical').classList.remove('active');
                }
            }
        });
    }

    // Inicio de la aplicación
    loadDB_FirebaseSim();
    setupEvents();
});