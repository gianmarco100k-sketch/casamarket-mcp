const fs = require('fs');
const path = require('path');
const XLSX = require('./node_modules/xlsx');

const excelPath = path.join(__dirname, 'REPORTE VENTAS.xlsx');
const productsPath = path.join(__dirname, 'productos_db.json');
const salesPath = path.join(__dirname, 'ventas_registradas.json');

function excelDateToJSDate(excelDate) {
    if (!excelDate) return new Date().toISOString();
    // Excel base date is 1899-12-30 due to a leap year bug in Lotus 1-2-3
    const date = new Date(Math.round((excelDate - 25569) * 86400 * 1000));
    return date.toISOString();
}

console.log('Reading database files...');
let products = [];
try {
    if (fs.existsSync(productsPath)) {
        products = JSON.parse(fs.readFileSync(productsPath, 'utf8'));
    }
} catch (e) {
    console.error('Error reading products database:', e);
}

try {
    const workbook = XLSX.readFile(excelPath);
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const rawData = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });

    if (rawData.length < 2) {
        console.log('REPORTE VENTAS.xlsx has no data.');
        process.exit(0);
    }

    const headers = rawData[0].map(h => String(h).toUpperCase().trim());
    console.log('Excel Headers:', headers);

    const colIdx = {
        fecha: headers.findIndex(h => h.includes('FECHA')),
        codigo: headers.findIndex(h => h.includes('CODIGO') || h.includes('CÓDIGO') || h === 'COD'),
        modelo: headers.findIndex(h => h.includes('MODELO') || h.includes('DESCRIPCION')),
        cantidad: headers.findIndex(h => h.includes('CANTIDAD') || h === 'CANT'),
        costo: headers.findIndex(h => h.includes('COSTO') || h.includes('PRECIO')),
        total: headers.findIndex(h => h.includes('TOTAL')),
        provincia: headers.findIndex(h => h.includes('PROVINCIA') || h.includes('ENVIO'))
    };

    console.log('Column Indices mapped:', colIdx);

    const importedSales = [];

    for (let r = 1; r < rawData.length; r++) {
        const row = rawData[r];
        if (!row || row.length === 0) continue;

        const codeRaw = colIdx.codigo !== -1 ? row[colIdx.codigo] : '';
        const code = String(codeRaw).trim();
        if (!code || code === 'CODIGO' || code === '-') continue;

        const rawDate = colIdx.fecha !== -1 ? row[colIdx.fecha] : '';
        const dateStr = typeof rawDate === 'number' ? excelDateToJSDate(rawDate) : new Date().toISOString();

        const model = colIdx.modelo !== -1 ? String(row[colIdx.modelo]).trim() : '';
        const qty = parseInt(row[colIdx.cantidad], 10) || 1;
        const price = parseFloat(row[colIdx.costo]) || 0;
        const total = parseFloat(row[colIdx.total]) || (qty * price);
        const provField = colIdx.provincia !== -1 ? String(row[colIdx.provincia]).trim() : '';

        // Determine destination
        const destination = (provField && provField.toLowerCase() !== 'lima' && provField.toLowerCase() !== 'callao') 
            ? 'Provincia' 
            : 'Lima';

        // Search product details in products_db.json
        const product = products.find(p => p.sku.toUpperCase() === code.toUpperCase());
        
        let modality = 'minorista';
        let commission = qty * 2.00;

        if (product) {
            // Compare and find closest price modality match
            const prices = {
                caja: product.precio_caja,
                mayor: product.precio_mayor,
                mayor_unidad: product.precio_mayor_unidad,
                minorista: product.precio_minorista,
                web: product.precio_web
            };

            let closestModality = 'minorista';
            let minDiff = Infinity;

            Object.keys(prices).forEach(key => {
                if (prices[key] !== null && prices[key] !== undefined) {
                    const diff = Math.abs(prices[key] - price);
                    if (diff < minDiff) {
                        minDiff = diff;
                        closestModality = key;
                    }
                }
            });

            // If the closest price is very close, we select it
            if (minDiff < 5.0) {
                modality = closestModality;
            } else {
                // Fallback heuristic
                modality = (qty >= 6 || price < (product.precio_minorista || 999)) ? 'mayor' : 'minorista';
            }

            // Calculate commission based on final modality
            if (['caja', 'mayor', 'mayor_unidad'].includes(modality)) {
                commission = total * 0.01;
            } else {
                commission = qty * 2.00;
            }
        } else {
            // Fallback for unknown product
            modality = qty >= 6 ? 'mayor' : 'minorista';
            commission = (modality === 'mayor') ? (total * 0.01) : (qty * 2.00);
        }

        importedSales.push({
            id: `excel_${r}_${crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2, 9)}`,
            seller: 'luis', // Assign imported data to primary user Luis Barrios
            date: dateStr,
            sku: code,
            description: model || (product ? product.nombre : code),
            quantity: qty,
            modality: modality,
            price_selected: price,
            total_amount: parseFloat(total.toFixed(2)),
            commission: parseFloat(commission.toFixed(2)),
            destination: destination
        });
    }

    console.log(`Successfully parsed ${importedSales.length} sales from Excel.`);

    // Write to sales database
    fs.writeFileSync(salesPath, JSON.stringify(importedSales, null, 2), 'utf8');
    console.log(`Saved imported sales to ${salesPath}`);

} catch (err) {
    console.error('Error importing sales:', err);
}
