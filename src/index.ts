#!/usr/bin/env node

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { homedir } from 'os';
import { join, dirname, basename } from 'path';
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'fs';
import { MootDB } from './db/index.js';

// Ensure data directory exists
const DATA_DIR = process.env.MOOT_DATA_DIR || join(homedir(), '.moot');
if (!existsSync(DATA_DIR)) {
  mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = join(DATA_DIR, 'memories.db');
const db = new MootDB(DB_PATH);

// Project file detection
const MOOT_FILE = '.moot';

interface ProjectConfig {
  project: string;
  created: string;
  path: string;
}

function findProjectFile(startDir: string): ProjectConfig | null {
  let currentDir = startDir;
  const root = dirname(currentDir);

  while (currentDir !== root) {
    const mootPath = join(currentDir, MOOT_FILE);
    if (existsSync(mootPath)) {
      try {
        const content = readFileSync(mootPath, 'utf-8');
        const config = JSON.parse(content) as ProjectConfig;
        config.path = currentDir;
        return config;
      } catch {
        // Invalid JSON, skip
      }
    }
    currentDir = dirname(currentDir);
  }
  return null;
}

function createProjectFile(dir: string, projectName: string): ProjectConfig {
  const config: ProjectConfig = {
    project: projectName,
    created: new Date().toISOString(),
    path: dir,
  };
  const mootPath = join(dir, MOOT_FILE);
  writeFileSync(mootPath, JSON.stringify(config, null, 2));
  return config;
}

// Detect current project from working directory
const CWD = process.cwd();
let currentProject = findProjectFile(CWD);

// Tool input schemas
const SaveMemorySchema = z.object({
  content: z.string().describe('The memory content to save'),
  tags: z.array(z.string()).optional().describe('Tags for categorization'),
  importance: z.enum(['low', 'medium', 'high']).optional().describe('Importance level'),
  global: z.boolean().optional().describe('Save as global memory (not project-scoped)'),
});

const RecallSchema = z.object({
  query: z.string().describe('Search query to find relevant memories'),
  limit: z.number().optional().default(10).describe('Max results to return'),
  global: z.boolean().optional().describe('Search global memories only'),
  includeGlobal: z.boolean().optional().default(true).describe('Include global memories in results'),
});

const ForgetSchema = z.object({
  id: z.string().optional().describe('Specific memory ID to forget'),
  query: z.string().optional().describe('Search query to find memories to forget'),
});

const ListSchema = z.object({
  limit: z.number().optional().default(20).describe('Max results to return'),
  offset: z.number().optional().default(0).describe('Offset for pagination'),
  global: z.boolean().optional().describe('List global memories only'),
});

const InitProjectSchema = z.object({
  name: z.string().optional().describe('Project name (defaults to directory name)'),
  path: z.string().optional().describe('Path to initialize (defaults to current directory)'),
});

// Create server
const server = new Server(
  {
    name: 'moot',
    version: '0.1.0',
  },
  {
    capabilities: {
      tools: {},
      resources: {},
    },
  }
);

// List available tools
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: 'save_memory',
        description: `Save information to long-term memory. ${currentProject ? `Currently linked to project "${currentProject.project}".` : 'No project linked - memories will be global.'} Use this to remember user preferences, project context, decisions, important facts, or anything worth recalling later.`,
        inputSchema: {
          type: 'object',
          properties: {
            content: {
              type: 'string',
              description: 'The memory content to save',
            },
            tags: {
              type: 'array',
              items: { type: 'string' },
              description: 'Tags for categorization (optional)',
            },
            importance: {
              type: 'string',
              enum: ['low', 'medium', 'high'],
              description: 'Importance level (optional)',
            },
            global: {
              type: 'boolean',
              description: 'Save as global memory, not scoped to current project (optional)',
            },
          },
          required: ['content'],
        },
      },
      {
        name: 'recall',
        description: `Search and retrieve memories. ${currentProject ? `Searching project "${currentProject.project}" + global memories.` : 'Searching global memories.'} Use this to find relevant past context, user preferences, project details, or previous decisions.`,
        inputSchema: {
          type: 'object',
          properties: {
            query: {
              type: 'string',
              description: 'Search query to find relevant memories',
            },
            limit: {
              type: 'number',
              description: 'Maximum number of results (default: 10)',
            },
            global: {
              type: 'boolean',
              description: 'Search only global memories',
            },
            includeGlobal: {
              type: 'boolean',
              description: 'Include global memories in project search (default: true)',
            },
          },
          required: ['query'],
        },
      },
      {
        name: 'forget',
        description: 'Remove memories. Either specify an exact ID or a search query to find and remove matching memories.',
        inputSchema: {
          type: 'object',
          properties: {
            id: {
              type: 'string',
              description: 'Specific memory ID to forget',
            },
            query: {
              type: 'string',
              description: 'Search query to find memories to forget',
            },
          },
        },
      },
      {
        name: 'list_memories',
        description: `List memories. ${currentProject ? `Currently showing project "${currentProject.project}".` : 'Showing global memories.'}`,
        inputSchema: {
          type: 'object',
          properties: {
            limit: {
              type: 'number',
              description: 'Maximum number of results (default: 20)',
            },
            offset: {
              type: 'number',
              description: 'Offset for pagination (default: 0)',
            },
            global: {
              type: 'boolean',
              description: 'List only global memories',
            },
          },
        },
      },
      {
        name: 'init_project',
        description: 'Initialize a .moot project file in a directory to link it to the memory database. This scopes all memories to this project.',
        inputSchema: {
          type: 'object',
          properties: {
            name: {
              type: 'string',
              description: 'Project name (defaults to directory name)',
            },
            path: {
              type: 'string',
              description: 'Path to initialize (defaults to current working directory)',
            },
          },
        },
      },
      {
        name: 'project_status',
        description: 'Get current project status and memory statistics.',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
    ],
  };
});

// Handle tool calls
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    switch (name) {
      case 'save_memory': {
        const input = SaveMemorySchema.parse(args);
        const projectScope = input.global ? undefined : currentProject?.project;

        const memory = db.save(input.content, {
          project: projectScope,
          tags: input.tags,
          importance: input.importance,
        });

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  success: true,
                  message: 'Memory saved successfully',
                  memory: {
                    id: memory.id,
                    content: memory.content,
                    project: memory.metadata.project || '(global)',
                    createdAt: memory.createdAt,
                  },
                },
                null,
                2
              ),
            },
          ],
        };
      }

      case 'recall': {
        const input = RecallSchema.parse(args);

        let results;
        if (input.global) {
          // Only global memories
          results = db.recall(input.query, { project: undefined, limit: input.limit });
          results = results.filter(r => !r.memory.metadata.project);
        } else if (currentProject) {
          // Project memories + optionally global
          const projectResults = db.recall(input.query, {
            project: currentProject.project,
            limit: input.limit,
          });

          if (input.includeGlobal !== false) {
            const globalResults = db.recall(input.query, { limit: input.limit });
            const globalOnly = globalResults.filter(r => !r.memory.metadata.project);
            // Merge and dedupe
            const seen = new Set(projectResults.map(r => r.memory.id));
            results = [...projectResults, ...globalOnly.filter(r => !seen.has(r.memory.id))];
          } else {
            results = projectResults;
          }
        } else {
          // No project - search all
          results = db.recall(input.query, { limit: input.limit });
        }

        if (results.length === 0) {
          const recent = db.getRecent({
            project: input.global ? undefined : currentProject?.project,
            limit: input.limit
          });
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    query: input.query,
                    currentProject: currentProject?.project || null,
                    resultsCount: 0,
                    message: 'No exact matches found. Here are recent memories:',
                    recentMemories: recent.map((m) => ({
                      id: m.id,
                      content: m.content,
                      project: m.metadata.project || '(global)',
                      tags: m.metadata.tags,
                      updatedAt: m.updatedAt,
                    })),
                  },
                  null,
                  2
                ),
              },
            ],
          };
        }

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  query: input.query,
                  currentProject: currentProject?.project || null,
                  resultsCount: results.length,
                  memories: results.slice(0, input.limit).map((r) => ({
                    id: r.memory.id,
                    content: r.memory.content,
                    project: r.memory.metadata.project || '(global)',
                    tags: r.memory.metadata.tags,
                    importance: r.memory.metadata.importance,
                    score: r.score,
                    updatedAt: r.memory.updatedAt,
                  })),
                },
                null,
                2
              ),
            },
          ],
        };
      }

      case 'forget': {
        const input = ForgetSchema.parse(args);

        if (input.id) {
          const success = db.forget(input.id);
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  success,
                  message: success ? 'Memory forgotten' : 'Memory not found',
                  id: input.id,
                }),
              },
            ],
          };
        }

        if (input.query) {
          const count = db.forgetByContent(input.query, currentProject?.project);
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  success: count > 0,
                  message: `Forgot ${count} matching memories`,
                  query: input.query,
                  count,
                }),
              },
            ],
          };
        }

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                success: false,
                message: 'Must provide either id or query to forget memories',
              }),
            },
          ],
        };
      }

      case 'list_memories': {
        const input = ListSchema.parse(args);
        const projectScope = input.global ? undefined : currentProject?.project;

        const { memories, total } = db.list({
          project: projectScope,
          limit: input.limit,
          offset: input.offset,
        });

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  currentProject: currentProject?.project || null,
                  total,
                  showing: memories.length,
                  offset: input.offset,
                  memories: memories.map((m) => ({
                    id: m.id,
                    content: m.content.substring(0, 200) + (m.content.length > 200 ? '...' : ''),
                    project: m.metadata.project || '(global)',
                    tags: m.metadata.tags,
                    importance: m.metadata.importance,
                    updatedAt: m.updatedAt,
                  })),
                },
                null,
                2
              ),
            },
          ],
        };
      }

      case 'init_project': {
        const input = InitProjectSchema.parse(args);
        const targetPath = input.path || CWD;
        const projectName = input.name || basename(targetPath);

        if (!existsSync(targetPath)) {
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  success: false,
                  message: `Directory does not exist: ${targetPath}`,
                }),
              },
            ],
          };
        }

        const existingConfig = findProjectFile(targetPath);
        if (existingConfig && existingConfig.path === targetPath) {
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  success: false,
                  message: `Project already initialized: ${existingConfig.project}`,
                  config: existingConfig,
                }),
              },
            ],
          };
        }

        const config = createProjectFile(targetPath, projectName);

        // Update current project if we're in this directory
        if (targetPath === CWD || CWD.startsWith(targetPath)) {
          currentProject = config;
        }

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  success: true,
                  message: `Project "${projectName}" initialized`,
                  config: {
                    project: config.project,
                    created: config.created,
                    file: join(targetPath, MOOT_FILE),
                  },
                },
                null,
                2
              ),
            },
          ],
        };
      }

      case 'project_status': {
        const stats = db.getStats();
        const projectMemories = currentProject
          ? db.list({ project: currentProject.project, limit: 1 })
          : null;

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  currentDirectory: CWD,
                  linkedProject: currentProject
                    ? {
                        name: currentProject.project,
                        created: currentProject.created,
                        path: currentProject.path,
                        memoriesCount: projectMemories?.total || 0,
                      }
                    : null,
                  global: {
                    totalMemories: stats.totalMemories,
                    allProjects: stats.projects,
                  },
                  dataLocation: DATA_DIR,
                },
                null,
                2
              ),
            },
          ],
        };
      }

      default:
        return {
          content: [{ type: 'text', text: `Unknown tool: ${name}` }],
          isError: true,
        };
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return {
      content: [{ type: 'text', text: `Error: ${message}` }],
      isError: true,
    };
  }
});

// List resources
server.setRequestHandler(ListResourcesRequestSchema, async () => {
  const stats = db.getStats();
  const resources = [
    {
      uri: 'moot://stats',
      name: 'Memory Statistics',
      description: 'Overview of stored memories and projects',
      mimeType: 'application/json',
    },
  ];

  if (currentProject) {
    resources.unshift({
      uri: `moot://project/${currentProject.project}`,
      name: `Current Project: ${currentProject.project}`,
      description: `Memories for current project`,
      mimeType: 'application/json',
    });
  }

  stats.projects.forEach((project) => {
    if (project !== currentProject?.project) {
      resources.push({
        uri: `moot://project/${project}`,
        name: `Project: ${project}`,
        description: `Memories for project ${project}`,
        mimeType: 'application/json',
      });
    }
  });

  return { resources };
});

// Read resources
server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
  const { uri } = request.params;

  if (uri === 'moot://stats') {
    const stats = db.getStats();
    return {
      contents: [
        {
          uri,
          mimeType: 'application/json',
          text: JSON.stringify(
            {
              ...stats,
              currentProject: currentProject?.project || null,
            },
            null,
            2
          ),
        },
      ],
    };
  }

  if (uri.startsWith('moot://project/')) {
    const project = uri.replace('moot://project/', '');
    const { memories, total } = db.list({ project, limit: 100 });
    return {
      contents: [
        {
          uri,
          mimeType: 'application/json',
          text: JSON.stringify({ project, total, memories }, null, 2),
        },
      ],
    };
  }

  throw new Error(`Unknown resource: ${uri}`);
});

// Start server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(`Moot MCP server running on stdio`);
  if (currentProject) {
    console.error(`Linked to project: ${currentProject.project}`);
  } else {
    console.error(`No .moot file found - run init_project to link a project`);
  }
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
