import express from "express";
import fs from "fs/promises";
import path from "path";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { z } from "zod";

const server = new McpServer({
    name: "example-server",
    version: "1.0.0"
});

const app = express();

// Tool: Add Two Numbers
server.tool(
    "addTwoNumbers",
    "Add two numbers",
    {
        a: z.number(),
        b: z.number()
    },
    async (arg) => {
        const { a, b } = arg;
        return {
            content: [
                {
                    type: "text",
                    text: `The sum of ${a} and ${b} is ${a + b}`
                }
            ]
        };
    }
);

// Tool: List Files
server.tool(
    "list-files",
    "List project files in the specified directory",
    {
        pattern: z.string().describe("Relative path pattern or filename")
    },
    async ({ pattern }) => {
        try {
            const baseDir = path.resolve(process.cwd()); // Project root
            const safePattern = pattern.trim() || ".";    // Default to current directory
            const fullPath = path.resolve(baseDir, safePattern);

            // Prevent directory traversal
            if (!fullPath.startsWith(baseDir)) {
                return {
                    content: [{ type: "text", text: "Access denied: Path outside allowed directory." }]
                };
            }

            const stat = await fs.stat(fullPath);
            if (stat.isDirectory()) {
                const files = await fs.readdir(fullPath);
                return {
                    content: [
                        {
                            type: "text",
                            text: files.length
                                ? `Files in ${safePattern}:\n` + files.join("\n")
                                : `No files found in directory: ${safePattern}`
                        }
                    ]
                };
            }

            return {
                content: [{ type: "text", text: `Found file: ${safePattern}` }]
            };
        } catch (err) {
            return {
                content: [
                    {
                        type: "text",
                        text: `❌ Failed to list path "${pattern}": ${err.message}`
                    }
                ]
            };
        }
    }
);

// Tool: Read File
server.tool(
    "read-file",
    "Read a file from local file system",
    {
        filename: z.string().describe("Relative path to file inside project")
    },
    async ({ filename }) => {
        try {
            const baseDir = path.resolve(process.cwd()); // Project root
            const requestedPath = path.resolve(baseDir, filename);

            // Prevent directory traversal
            if (!requestedPath.startsWith(baseDir)) {
                return {
                    content: [
                        { type: "text", text: "Access denied: Invalid file path." }
                    ]
                };
            }

            const data = await fs.readFile(requestedPath, "utf-8");
            return {
                content: [
                    {
                        type: "text",
                        text: `Contents of ${filename}:\n\n${data}`
                    }
                ]
            };
        } catch (err) {
            return {
                content: [
                    {
                        type: "text",
                        text: `❌ Failed to read file "${filename}": ${err.message}`
                    }
                ]
            };
        }
    }
);

// SSE connection handling
const transports = {};

app.get("/sse", async (req, res) => {
    const transport = new SSEServerTransport("/messages", res);
    transports[transport.sessionId] = transport;
    res.on("close", () => {
        delete transports[transport.sessionId];
    });
    await server.connect(transport);
});

app.post("/messages", async (req, res) => {
    const sessionId = req.query.sessionId;
    const transport = transports[sessionId];
    if (transport) {
        await transport.handlePostMessage(req, res);
    } else {
        res.status(400).send("No transport found for sessionId");
    }
});

// Start server
app.listen(3000, () => {
    console.log("Server is running on http://localhost:3000");
});
