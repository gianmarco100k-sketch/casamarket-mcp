const fs = require('fs');
const path = require('path');
const XLSX = require('./node_modules/xlsx');

const excelPath = path.join(__dirname, 'CODIGO ACTUALIZADO DEFINITIVO 12-08 D.xlsx');
const outputPath = path.join(__dirname, 'productos_db.json');

// Load existing images if available to avoid overwriting manually uploaded photos
const existingImages = {};
try {
    if (fs.existsSync(outputPath)) {
        const existingData = JSON.parse(fs.readFileSync(outputPath, 'utf8'));
        existingData.forEach(p => {
            if (p.sku && p.image) {
                existingImages[p.sku] = p.image;
            }
        });
        console.log(`Loaded ${Object.keys(existingImages).length} existing product images from database.`);
    }
} catch (e) {
    console.error('Could not load existing product images:', e.message);
}

console.log('Reading Excel file...');
try {
    const workbook = XLSX.readFile(excelPath);
    const allProducts = [];

    console.log(`Found ${workbook.SheetNames.length} sheets. Starting parsing...`);

    workbook.SheetNames.forEach(sheetName => {
        const sheet = workbook.Sheets[sheetName];
        // Convert to array of arrays
        const rawData = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });

        if (rawData.length === 0) {
            console.log(`Sheet "${sheetName}" is empty.`);
            return;
        }

        // Find header row (must contain 'CODIGO' or similar, and 'DESCRIPCION' or similar)
        let headerRowIdx = -1;
        for (let i = 0; i < Math.min(rawData.length, 15); i++) {
            const row = rawData[i].map(cell => String(cell).toUpperCase().trim());
            const hasCodigo = row.some(cell => cell.includes('CODIGO') || cell.includes('CÓDIGO') || cell === 'COD');
            const hasDescripcion = row.some(cell => cell.includes('DESCRIPCION') || cell.includes('DESCRIPCIÓN') || cell.includes('MODELO'));
            if (hasCodigo && hasDescripcion) {
                headerRowIdx = i;
                break;
            }
        }

        if (headerRowIdx === -1) {
            console.log(`Could not find header row in sheet "${sheetName}". Skipping.`);
            return;
        }

        const headers = rawData[headerRowIdx].map(cell => String(cell).toUpperCase().trim());
        
        // Find indices of columns
        const colIdx = {
            codigo: headers.findIndex(h => h.includes('CODIGO') || h.includes('CÓDIGO') || h === 'COD'),
            descripcion: headers.findIndex(h => h.includes('DESCRIPCION') || h.includes('DESCRIPCIÓN') || h.includes('MODELO')),
            packing: headers.findIndex(h => h.includes('PACKING') || h.includes('EMPAQUE')),
            caja: headers.findIndex(h => h.includes('CAJA') || h.includes('X CAJA')),
            mayor: headers.findIndex(h => (h.includes('MAYOR') || h.includes('X MAYOR')) && !h.includes('UNIDAD') && !h.includes('MIN')),
            mayor_unidad: headers.findIndex(h => h.includes('MAYOR UNIDAD') || h.includes('LISTA') || (h.includes('UNIDAD') && h.includes('MAYOR'))),
            minorista: headers.findIndex(h => h.includes('MINORISTA') || h.includes('AL POR MENOR') || h.includes('MENOR') || h.includes('P. MENOR')),
            wepp: headers.findIndex(h => h.includes('WEPP') || h.includes('WEB') || h.includes('VENTAS WEB'))
        };

        let parsedCount = 0;

        for (let r = headerRowIdx + 1; r < rawData.length; r++) {
            const row = rawData[r];
            if (!row || row.length === 0) continue;

            const codeRaw = colIdx.codigo !== -1 ? row[colIdx.codigo] : '';
            const code = String(codeRaw).trim();

            // Skip empty codes or headers-like rows
            if (!code || code === 'CODIGO' || code === 'CÓDIGO' || code === '-' || code.toUpperCase() === 'FOTOS') {
                continue;
            }

            const desc = colIdx.descripcion !== -1 ? String(row[colIdx.descripcion]).trim() : '';
            
            // Parse packing
            const packingRaw = colIdx.packing !== -1 ? String(row[colIdx.packing]).trim() : '1';
            const packing = parsePacking(packingRaw);

            // Helper to parse price float
            const getPrice = (val) => {
                if (val === undefined || val === null || val === '') return null;
                let s = String(val).toUpperCase().trim().replace(/S\/\.?\s*/g, '').replace(/,/g, '');
                if (s === 'AGOTADO' || s === 'AGOTADA' || s === 'AGOTADOI' || s === 'AGOITADO' || s === 'S/D' || s === '-') return null;
                const num = parseFloat(s);
                return isNaN(num) ? null : num;
            };

            const precioCaja = colIdx.caja !== -1 ? getPrice(row[colIdx.caja]) : null;
            const precioMayor = colIdx.mayor !== -1 ? getPrice(row[colIdx.mayor]) : null;
            const precioMayorUnidad = colIdx.mayor_unidad !== -1 ? getPrice(row[colIdx.mayor_unidad]) : null;
            const precioMinorista = colIdx.minorista !== -1 ? getPrice(row[colIdx.minorista]) : null;
            const precioWeb = colIdx.wepp !== -1 ? getPrice(row[colIdx.wepp]) : null;

            // Only add if we have at least one valid price
            if (precioCaja !== null || precioMayor !== null || precioMayorUnidad !== null || precioMinorista !== null || precioWeb !== null) {
                allProducts.push({
                    sku: code,
                    nombre: desc || code,
                    category: sheetName,
                    packing: packing,
                    precio_caja: precioCaja,
                    precio_mayor: precioMayor,
                    precio_mayor_unidad: precioMayorUnidad,
                    precio_minorista: precioMinorista,
                    precio_web: precioWeb,
                    image: existingImages[code] || null
                });
                parsedCount++;
            }
        }

        console.log(`Parsed ${parsedCount} products from sheet "${sheetName}".`);
    });

    // Save as JSON
    fs.writeFileSync(outputPath, JSON.stringify(allProducts, null, 2), 'utf8');
    console.log(`\nSuccessfully cached ${allProducts.length} total products to ${outputPath}`);

} catch (error) {
    console.error('Error parsing Excel:', error);
}

// Helper function to parse packing
function parsePacking(val) {
    if (val === undefined || val === null) return 1;
    let s = String(val).trim().toUpperCase();
    if (!s || s === 'AGOTADO' || s === 'S/D' || s === '-' || s === 'AGOTADA') return 1;
    
    // Check if format like 3X18, 3 X 18, 20x12
    if (s.includes('X')) {
        let parts = s.split('X');
        if (parts.length >= 2) {
            let secondPart = parts[1].trim();
            let num = parseInt(secondPart, 10);
            if (!isNaN(num)) return num;
        }
    }
    
    let num = parseInt(s, 10);
    if (!isNaN(num)) return num;
    return 1; // Default to 1 if we can't parse it
}
