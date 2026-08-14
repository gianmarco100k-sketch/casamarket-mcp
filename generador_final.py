import os
import sys
import json
import datetime
import pandas as pd
from openpyxl import load_workbook
from openpyxl.styles import Alignment

# ---------------------------------------------------------------------------
# CONFIGURACIÓN
# ---------------------------------------------------------------------------
PROJECT_DIR = "/Users/gianmarco/code/casamarket-mcp"
SCRATCH_DIR = "/Users/gianmarco/.gemini/antigravity/brain/d9e47c31-fb52-43cb-939f-943f80988c9a/scratch"

# Detectar el escritorio de forma portable
desktop_path = os.path.join(os.path.expanduser("~"), "Desktop")
output_dir = os.path.join(desktop_path, "PRUEBA_PRODUCTOS_SHOPIFY")
datos_originales_dir = os.path.join(output_dir, "datos_originales")
excel_output_path = os.path.join(output_dir, "productos_shopify_prueba.xlsx")

os.makedirs(output_dir, exist_ok=True)
os.makedirs(datos_originales_dir, exist_ok=True)

# ---------------------------------------------------------------------------
# REFORMULACIONES DE SHOPIFY (GENERADAS POR IA NATIVAMENTE)
# ---------------------------------------------------------------------------
reformulaciones = {
    "QH9010": {
        "titulo_shopify": "Camión de Juguete a Control Remoto 2.4Ghz con Remolque",
        "descripcion_corta": "Divierte a los más pequeños con este camión remolque de juguete a control remoto de 2.4Ghz. Este vehículo a escala eléctrica es perfecto tanto para interiores como exteriores, permitiendo a los niños controlar el camión de manera sencilla gracias a su control de canales diseñado para principiantes. Está fabricado en plástico resistente y cuenta con un sistema de control inalámbrico que permite dirigir el vehículo con gran precisión. Es el regalo ideal para incentivar la coordinación y la diversión en casa con un juguete de alta velocidad y gran realismo.",
        "descripcion_completa": "¡Lleva la emoción de las carreteras a tu hogar con este increíble camión de juguete con remolque a control remoto! Diseñado especialmente para los pequeños aficionados a los vehículos de construcción y carga, este camión teledirigido cuenta con tecnología de control de 2.4Ghz, asegurando una conexión estable y sin interferencias durante el juego. Su diseño a escala 1:12 resalta detalles realistas del vehículo.\n\nEl juguete está construido con plástico resistente y duradero, ideal para resistir horas de juego en interiores y exteriores. Cuenta con un sistema eléctrico sencillo de operar, lo que lo hace perfecto para operadores principiantes de 8 a 13 años. El control remoto permite una dirección fluida del camión y su remolque. Viene presentado en una atractiva caja de color lista para regalo, convirtiéndose en el artículo perfecto para cumpleaños o sorpresas. Importado con los más altos estándares de calidad, es una excelente opción de entretenimiento sano y dinámico para los niños en el Perú.",
        "caracteristicas_en_parrafo": "Este camión de juguete con remolque está fabricado en plástico y funciona de forma eléctrica mediante un sistema de control remoto de 2.4Ghz de 10 canales. Pertenece a la categoría de vehículos RC en carretera a escala 1:12 y es ideal para el uso de principiantes en interiores y exteriores. Se presenta en una caja de color, corresponde a los modelos KB043402 y KB043403, y las medidas de su embalaje son de 48.00 x 13.00 x 30.00 cm, con un empaque master de 12 unidades.",
        "ficha_tecnica": (
            "- Material: Plástico\n"
            "- Funciones: Control remoto de 2.4Ghz y 10 canales de dirección\n"
            "- Tipo: Camión remolque a control remoto eléctrico (escala 1:12)\n"
            "- Modelo: KB043402 / KB043403\n"
            "- Presentación: Caja de color\n"
            "- Medidas: Embalaje de 48.00 * 13.00 * 30.00 cm\n"
            "- Unidades por caja: 12 unidades por cartón\n"
            "- Peso: Peso bruto por lote de 25.0 kg\n"
            "- Origen: Guangdong, China\n"
            "- Otros datos: Funciona con batería para el controlador (2 pilas AA no incluidas) y es apto para niños de 8 años a más."
        )
    },
    "GK-90": {
        "titulo_shopify": "Lagarto de Juguete Trepador de Pared con Control Remoto",
        "descripcion_corta": "Sorprende a los niños con este divertido lagarto biónico de juguete que camina por las paredes y el techo. Cuenta con un innovador sistema de adsorción por vacío que le permite adherirse a superficies verticales y un control remoto de 2.4Ghz de 4 canales fácil de manejar. Además, simula el movimiento de gateo de un animal real y tiene ojos con luces LED brillantes para un aspecto más llamativo. Fabricado en plástico duradero, es una opción ideal de entretenimiento educativo y dinámico para el hogar.",
        "descripcion_completa": "¡La diversión desafía la gravedad con este asombroso lagarto de juguete trepador de paredes! Gracias a su avanzada tecnología de adsorción por vacío, este lagarto biónico eléctrico puede caminar de forma segura sobre paredes, vidrios y techos, además de desplazarse por el suelo. Su sistema de control remoto de 2.4Ghz y 4 canales ofrece una excelente señal de hasta 30 metros de distancia, perfecta para evitar interferencias.\n\nEl juguete simula el gateo realista de un lagarto real y cuenta con llamativos ojos iluminados con luces LED que encantan a los niños. Diseñado para un nivel de habilidad de principiante, es ideal para niños de 2 a 13 años. Está fabricado en plástico resistente y viene presentado en una atractiva caja con ventana que permite apreciar el juguete antes de abrirlo. Incluye baterías recargables para el lagarto, cargador, control remoto y manual, lo que lo hace una opción de importación de primer nivel lista para jugar.",
        "caracteristicas_en_parrafo": "Este juguete de lagarto trepador de pared está fabricado en plástico y funciona con energía eléctrica mediante control remoto de 4 canales con un alcance de 30 metros. Cuenta con la característica de adsorción por vacío para desplazarse en paredes e interiores, e incluye ojos con luces LED para simular el gateo. El modelo es HC800237, se presenta en una caja con ventana e incluye baterías, cargador, control remoto y caja original, con un empaque master de 24 piezas.",
        "ficha_tecnica": (
            "- Material: Plástico\n"
            "- Funciones: Adsorción por vacío para trepar paredes, simulación de gateo y ojos con luces LED\n"
            "- Tipo: Lagarto biónico de juguete con control remoto de 4 canales\n"
            "- Modelo: HC800237\n"
            "- Presentación: Caja con ventana\n"
            "- Medidas: Medidas del cartón master de 52 x 33 x 51.5 cm\n"
            "- Unidades por caja: 24 piezas por cartón\n"
            "- Peso: Peso neto del cartón master de 8.7 kg\n"
            "- Origen: Guangdong, China\n"
            "- Otros datos: Control remoto requiere 2 pilas AA (no incluidas), incluye cargador y manual de instrucciones."
        )
    }
}

def main():
    target_codes = ["QH9010", "GK-90"]
    rows = []
    
    # 1. Leer los archivos RAW y generar JSON finales
    for code in target_codes:
        raw_path = os.path.join(SCRATCH_DIR, f"{code}_raw.json")
        if not os.path.exists(raw_path):
            print(f"⚠️ Alerta: No se encontró el archivo temporal raw de {code}.")
            # Registrar como no encontrado
            rows.append({
                "CODIGO": code,
                "URL_ALIBABA": "",
                "TITULO_ORIGINAL": "",
                "DESCRIPCION_ORIGINAL": "",
                "CARACTERISTICAS_ORIGINALES": "",
                "TITULO_SHOPIFY": "",
                "DESCRIPCION_CORTA": "",
                "DESCRIPCION_COMPLETA": "",
                "CARACTERISTICAS_EN_PARRAFO": "",
                "FICHA_TECNICA": "",
                "ESTADO": "Código no encontrado",
                "ERROR": "No se encontraron los datos temporales del scraper.",
                "FECHA_PROCESAMIENTO": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            })
            continue
            
        with open(raw_path, "r", encoding="utf-8") as f:
            raw_data = json.load(f)
            
        estado = raw_data.get("status", "Cargado")
        error_text = raw_data.get("error", "")
        
        # Combinar con reformulaciones si se cargó correctamente
        ref = reformulaciones.get(code, {})
        
        if estado == "Cargado":
            # Escribir el archivo JSON final en datos_originales
            final_json = {
                **raw_data,
                "shopify_reformatted": ref
            }
            final_json_path = os.path.join(datos_originales_dir, f"{code}.json")
            with open(final_json_path, "w", encoding="utf-8") as jf:
                json.dump(final_json, jf, ensure_ascii=False, indent=4)
            print(f"✅ Guardado JSON final en Escritorio para {code}.")
            
            # Preparar fila de Excel
            rows.append({
                "CODIGO": code,
                "URL_ALIBABA": raw_data.get("url", ""),
                "TITULO_ORIGINAL": raw_data.get("title_original", ""),
                "DESCRIPCION_ORIGINAL": raw_data.get("description_original", ""),
                "CARACTERISTICAS_ORIGINALES": json.dumps(raw_data.get("attributes_original", {}), ensure_ascii=False),
                "TITULO_SHOPIFY": ref.get("titulo_shopify", ""),
                "DESCRIPCION_CORTA": ref.get("descripcion_corta", ""),
                "DESCRIPCION_COMPLETA": ref.get("descripcion_completa", ""),
                "CARACTERISTICAS_EN_PARRAFO": ref.get("caracteristicas_en_parrafo", ""),
                "FICHA_TECNICA": ref.get("ficha_tecnica", ""),
                "ESTADO": "Completado",
                "ERROR": "",
                "FECHA_PROCESAMIENTO": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            })
        else:
            # Caso con error
            rows.append({
                "CODIGO": code,
                "URL_ALIBABA": raw_data.get("url", ""),
                "TITULO_ORIGINAL": "",
                "DESCRIPCION_ORIGINAL": "",
                "CARACTERISTICAS_ORIGINALES": "",
                "TITULO_SHOPIFY": "",
                "DESCRIPCION_CORTA": "",
                "DESCRIPCION_COMPLETA": "",
                "CARACTERISTICAS_EN_PARRAFO": "",
                "FICHA_TECNICA": "",
                "ESTADO": estado,
                "ERROR": error_text,
                "FECHA_PROCESAMIENTO": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            })

    # 2. Generar archivo Excel
    df = pd.DataFrame(rows)
    df.to_excel(excel_output_path, index=False)
    
    # 3. Aplicar estilos, congelar panel y wrap text usando openpyxl
    try:
        wb = load_workbook(excel_output_path)
        ws = wb.active
        
        # Congelar primera fila
        ws.freeze_panes = "A2"
        
        # Aplicar wrap text (ajuste de texto) y ajustar ancho de columnas
        for col in ws.columns:
            max_len = 0
            col_letter = col[0].column_letter
            
            for cell in col:
                val_str = str(cell.value or '')
                max_len = max(max_len, len(val_str))
                
                # Activar ajuste de texto en columnas de descripción / texto largo
                if col_letter in ['D', 'E', 'G', 'H', 'I', 'J']:  # D, E, G, H, I, J son descripciones y tablas
                    cell.alignment = Alignment(wrap_text=True, vertical="top")
                else:
                    cell.alignment = Alignment(vertical="top")
            
            # Ajustar ancho de columna de manera dinámica
            adjusted_width = min(max(max_len + 3, 10), 50)  # Limitar ancho máximo a 50 para evitar celdas gigantescas
            ws.column_dimensions[col_letter].width = adjusted_width
            
        wb.save(excel_output_path)
        print(f"📊 Excel final formateado con éxito en: {excel_output_path}")
        
    except Exception as e:
        print(f"⚠️ Error aplicando formato de Excel: {e}")

if __name__ == "__main__":
    main()
