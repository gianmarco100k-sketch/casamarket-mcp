const { Server } = require("@modelcontextprotocol/sdk/server/index.js");
const { StdioServerTransport } = require("@modelcontextprotocol/sdk/server/stdio.js");
const { CallToolRequestSchema, ListToolsRequestSchema } = require("@modelcontextprotocol/sdk/types.js");
const fs = require("fs");
const path = require("path");
const http = require("http");

// Path to the mock database
const DB_PATH = path.join(__dirname, "productos.json");

// Helper function to read database
function readDatabase() {
  try {
    const data = fs.readFileSync(DB_PATH, "utf8");
    return JSON.parse(data);
  } catch (error) {
    console.error("Error reading database:", error);
    return [];
  }
}

// 1. Initialize MCP Server
const mcpServer = new Server(
  {
    name: "casamarket-mcp-server",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// List available tools for the AI using ListToolsRequestSchema
mcpServer.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: "get_product_stock",
        description: "Consulta el stock, nombre y precio de un producto en la base de datos de Casamarket usando su código SKU.",
        inputSchema: {
          type: "object",
          properties: {
            sku: {
              type: "string",
              description: "El SKU del producto (ej: 'CAM-BASICA', 'ZAP-DEPORTIVO', etc.)"
            }
          },
          required: ["sku"]
        }
      }
    ]
  };
});

// Handle tool calls from the AI using CallToolRequestSchema
mcpServer.setRequestHandler(CallToolRequestSchema, async (request) => {
  if (request.params.name === "get_product_stock") {
    const skuArg = request.params.arguments?.sku;
    if (!skuArg) {
      return {
        content: [{ type: "text", text: "Error: No se proporcionó el parámetro 'sku'." }],
        isError: true
      };
    }

    const products = readDatabase();
    const cleanSku = skuArg.trim().toUpperCase();
    const product = products.find(p => p.sku.toUpperCase() === cleanSku);

    if (!product) {
      return {
        content: [{ type: "text", text: `El producto con el SKU '${skuArg}' no fue encontrado en Casamarket.` }]
      };
    }

    return {
      content: [
        {
          type: "text",
          text: `INFORMACIÓN DE STOCK - CASAMARKET:\n- Producto: ${product.nombre}\n- SKU: ${product.sku}\n- Stock disponible: ${product.stock} unidades\n- Precio: $${product.precio} COP`
        }
      ]
    };
  }

  throw new Error("Herramienta no encontrada");
});

// Start the MCP Stdio Transport
const transport = new StdioServerTransport();
mcpServer.connect(transport).catch(err => {
  console.error("Failed to connect MCP server:", err);
});

// 2. HTTP Server for the GUI (Dashboard)
// We will serve a beautiful dashboard on port 3000
const PORT = process.env.PORT || 3000;

const webServer = http.createServer((req, res) => {
  // Simple API endpoint to check stock
  if (req.url.startsWith("/api/stock")) {
    const urlObj = new URL(req.url, `http://${req.headers.host}`);
    const sku = urlObj.searchParams.get("sku");
    
    if (!sku) {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Missing 'sku' parameter" }));
      return;
    }

    const products = readDatabase();
    const cleanSku = sku.trim().toUpperCase();
    const product = products.find(p => p.sku.toUpperCase() === cleanSku || p.nombre.toLowerCase().includes(sku.toLowerCase()));

    if (!product) {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Product not found" }));
      return;
    }

    res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
    res.end(JSON.stringify(product));
    return;
  }

  // API endpoint to list all products (useful for the GUI)
  if (req.url === "/api/products") {
    const products = readDatabase();
    res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
    res.end(JSON.stringify(products));
    return;
  }

  // Serve the HTML GUI
  if (req.url === "/" || req.url === "/index.html") {
    const htmlPath = path.join(__dirname, "index.html");
    fs.readFile(htmlPath, "utf8", (err, content) => {
      if (err) {
        res.writeHead(500, { "Content-Type": "text/plain" });
        res.end("Internal Server Error: Missing index.html");
        return;
      }
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(content);
    });
    return;
  }

  // 404 for other URLs
  res.writeHead(404, { "Content-Type": "text/plain" });
  res.end("Not Found");
});

webServer.listen(PORT, () => {
  // Important: We must write logs to stderr, NOT stdout!
  console.error(`Web GUI dashboard is running on http://localhost:${PORT}`);
});
