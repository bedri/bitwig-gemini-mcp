const fs = require('fs');
const path = require('path');
const { Client, Server } = require('node-osc');

// Stderr logger for debugging without corrupting JSON-RPC on stdout
function debugLog(msg) {
  fs.writeSync(2, `[Bitwig MCP Server Debug] ${msg}\n`);
}

debugLog('Starting Bitwig MCP Server...');

// Connect to Bitwig (Listening on Port 9000)
const bitwigClient = new Client('127.0.0.1', 9000);

// Cache for Bitwig project state
const state = {
  isPlaying: false,
  tempo: 120.0,
  isLoopEnabled: false,
  tracks: Array.from({ length: 64 }, (_, i) => ({
    index: i,
    exists: false,
    name: `Track ${i + 1}`,
    type: 'Unknown',
    volume: 1.0,
    pan: 0.5,
    mute: false,
    solo: false,
    arm: false
  }))
};

// Start OSC Server (Listening on Port 9001 for state updates from Bitwig)
let oscServer;
try {
  oscServer = new Server(9001, '127.0.0.1', () => {
    debugLog('OSC Receiver listening on port 9001');
  });

  oscServer.on('message', (msg) => {
    try {
      const address = msg[0];
      const val = msg[1];
      
      // Parse transport updates
      if (address === '/status/playing') {
        state.isPlaying = Boolean(val);
      } else if (address === '/status/tempo') {
        state.tempo = Number(val);
      } else if (address === '/status/loop') {
        state.isLoopEnabled = Boolean(val);
      } 
      // Parse track updates (e.g. /track/0/name)
      else if (address.startsWith('/track/')) {
        const parts = address.split('/');
        const trackIdx = parseInt(parts[2], 10);
        const attribute = parts[3];
        
        if (trackIdx >= 0 && trackIdx < 64) {
          const track = state.tracks[trackIdx];
          if (attribute === 'exists') {
            track.exists = Boolean(val);
          } else if (attribute === 'name') {
            track.name = String(val);
          } else if (attribute === 'type') {
            track.type = String(val);
          } else if (attribute === 'volume') {
            track.volume = Number(val);
          } else if (attribute === 'pan') {
            track.pan = Number(val);
          } else if (attribute === 'mute') {
            track.mute = Boolean(val);
          } else if (attribute === 'solo') {
            track.solo = Boolean(val);
          } else if (attribute === 'arm') {
            track.arm = Boolean(val);
          }
        }
      }
    } catch (err) {
      debugLog(`Error processing OSC message: ${err.message}`);
    }
  });
} catch (e) {
  debugLog(`Failed to start OSC receiver on port 9001: ${e.message}`);
}

// Tool execution router
async function executeTool(name, args) {
  debugLog(`Executing tool: ${name} with arguments: ${JSON.stringify(args)}`);

  try {
    if (name === 'get_state') {
      // Filter list to only show existing tracks for brevity
      const existingTracks = state.tracks.filter(t => t.exists);
      const summary = {
        transport: {
          isPlaying: state.isPlaying,
          tempo: state.tempo,
          isLoopEnabled: state.isLoopEnabled
        },
        activeTracks: existingTracks
      };
      return formatTextResponse(JSON.stringify(summary, null, 2));
    }

    if (name === 'play') {
      await bitwigClient.send('/transport/play');
      return formatTextResponse('Sent Play command to Bitwig.');
    }

    if (name === 'stop') {
      await bitwigClient.send('/transport/stop');
      return formatTextResponse('Sent Stop command to Bitwig.');
    }

    if (name === 'record') {
      await bitwigClient.send('/transport/record');
      return formatTextResponse('Sent Record command to Bitwig.');
    }

    if (name === 'toggle_loop') {
      await bitwigClient.send('/transport/toggle_loop');
      return formatTextResponse('Sent Toggle Loop command to Bitwig.');
    }

    if (name === 'set_tempo') {
      const { bpm } = args;
      if (typeof bpm !== 'number' || bpm < 20 || bpm > 666) {
        throw new Error('Invalid tempo. Must be a number between 20 and 666 BPM.');
      }
      await bitwigClient.send('/transport/set_tempo', parseFloat(bpm));
      return formatTextResponse(`Sent Set Tempo to ${bpm} BPM command to Bitwig.`);
    }

    if (name === 'set_track_volume') {
      const { track_index, volume } = args;
      if (typeof track_index !== 'number' || track_index < 0 || track_index >= 64) {
        throw new Error('Invalid track_index. Must be between 0 and 15.');
      }
      if (typeof volume !== 'number' || volume < 0.0 || volume > 1.0) {
        throw new Error('Invalid volume. Must be a number between 0.0 and 1.0.');
      }
      await bitwigClient.send('/track/volume', parseInt(track_index, 10), parseFloat(volume));
      return formatTextResponse(`Sent Set Volume to ${volume} for Track ${track_index} to Bitwig.`);
    }

    if (name === 'set_track_pan') {
      const { track_index, pan } = args;
      if (typeof track_index !== 'number' || track_index < 0 || track_index >= 64) {
        throw new Error('Invalid track_index. Must be between 0 and 15.');
      }
      if (typeof pan !== 'number' || pan < 0.0 || pan > 1.0) {
        throw new Error('Invalid pan. Must be a number between 0.0 and 1.0.');
      }
      await bitwigClient.send('/track/pan', parseInt(track_index, 10), parseFloat(pan));
      return formatTextResponse(`Sent Set Pan to ${pan} for Track ${track_index} to Bitwig.`);
    }

    if (name === 'set_track_mute') {
      const { track_index, mute } = args;
      if (typeof track_index !== 'number' || track_index < 0 || track_index >= 64) {
        throw new Error('Invalid track_index. Must be between 0 and 15.');
      }
      await bitwigClient.send('/track/mute', parseInt(track_index, 10), mute ? 1 : 0);
      return formatTextResponse(`Sent Set Mute to ${mute} for Track ${track_index} to Bitwig.`);
    }

    if (name === 'set_track_solo') {
      const { track_index, solo } = args;
      if (typeof track_index !== 'number' || track_index < 0 || track_index >= 64) {
        throw new Error('Invalid track_index. Must be between 0 and 15.');
      }
      await bitwigClient.send('/track/solo', parseInt(track_index, 10), solo ? 1 : 0);
      return formatTextResponse(`Sent Set Solo to ${solo} for Track ${track_index} to Bitwig.`);
    }

    if (name === 'set_track_arm') {
      const { track_index, arm } = args;
      if (typeof track_index !== 'number' || track_index < 0 || track_index >= 64) {
        throw new Error('Invalid track_index. Must be between 0 and 15.');
      }
      await bitwigClient.send('/track/arm', parseInt(track_index, 10), arm ? 1 : 0);
      return formatTextResponse(`Sent Set Arm to ${arm} for Track ${track_index} to Bitwig.`);
    }

    if (name === 'launch_scene') {
      const { scene_index } = args;
      if (typeof scene_index !== 'number' || scene_index < 0) {
        throw new Error('Invalid scene_index. Must be a non-negative integer.');
      }
      await bitwigClient.send('/scene/launch', parseInt(scene_index, 10));
      return formatTextResponse(`Sent Launch Scene ${scene_index} command to Bitwig.`);
    }

    if (name === 'undo') {
      await bitwigClient.send('/application/undo');
      return formatTextResponse('Sent Undo command to Bitwig.');
    }

    if (name === 'redo') {
      await bitwigClient.send('/application/redo');
      return formatTextResponse('Sent Redo command to Bitwig.');
    }

    if (name === 'create_audio_track') {
      const { position } = args;
      const pos = typeof position === 'number' ? position : -1;
      await bitwigClient.send('/application/create_audio_track', parseInt(pos, 10));
      return formatTextResponse(`Sent Create Audio Track command to Bitwig at position ${pos}.`);
    }

    if (name === 'create_instrument_track') {
      const { position } = args;
      const pos = typeof position === 'number' ? position : -1;
      await bitwigClient.send('/application/create_instrument_track', parseInt(pos, 10));
      return formatTextResponse(`Sent Create Instrument Track command to Bitwig at position ${pos}.`);
    }

    if (name === 'set_track_name') {
      const { track_index, name: newName } = args;
      if (typeof track_index !== 'number' || track_index < 0 || track_index >= 64) {
        throw new Error('Invalid track_index. Must be between 0 and 15.');
      }
      if (typeof newName !== 'string') {
        throw new Error('Invalid name. Must be a string.');
      }
      await bitwigClient.send('/track/name', parseInt(track_index, 10), newName);
      return formatTextResponse(`Sent Set Name to "${newName}" for Track ${track_index} to Bitwig.`);
    }

    throw new Error(`Unknown tool: ${name}`);
  } catch (err) {
    debugLog(`Error executing tool: ${err.message}`);
    throw err;
  }
}

function formatTextResponse(text) {
  return {
    content: [
      {
        type: 'text',
        text
      }
    ]
  };
}

// JSON-RPC Stdin/Stdout message parser
let buffer = '';
process.stdin.on('data', (chunk) => {
  buffer += chunk.toString();
  let lineEnd;
  while ((lineEnd = buffer.indexOf('\n')) !== -1) {
    const line = buffer.slice(0, lineEnd).trim();
    buffer = buffer.slice(lineEnd + 1);
    if (line) {
      handleRequest(line);
    }
  }
});

async function handleRequest(line) {
  try {
    const request = JSON.parse(line);
    
    if (request.id === undefined) {
      debugLog(`Received notification: ${request.method || 'unknown'}.`);
      return;
    }

    let result = null;
    let error = null;

    if (request.method === 'initialize') {
      result = {
        protocolVersion: '2024-11-05',
        capabilities: {
          tools: {}
        },
        serverInfo: {
          name: 'bitwig-mcp-server',
          version: '1.0.0'
        }
      };
    } else if (request.method === 'tools/list') {
      result = {
        tools: [
          {
            name: 'get_state',
            description: 'Returns current transport state (playing, tempo, looping) and the active tracks inside Bitwig Studio.',
            inputSchema: { type: 'object', properties: {} }
          },
          {
            name: 'play',
            description: 'Starts playback in Bitwig Studio.',
            inputSchema: { type: 'object', properties: {} }
          },
          {
            name: 'stop',
            description: 'Stops playback in Bitwig Studio.',
            inputSchema: { type: 'object', properties: {} }
          },
          {
            name: 'record',
            description: 'Toggles project recording in Bitwig Studio.',
            inputSchema: { type: 'object', properties: {} }
          },
          {
            name: 'toggle_loop',
            description: 'Toggles looping in the Arranger view.',
            inputSchema: { type: 'object', properties: {} }
          },
          {
            name: 'set_tempo',
            description: 'Sets the project tempo (BPM) in Bitwig Studio.',
            inputSchema: {
              type: 'object',
              properties: {
                bpm: { type: 'number', description: 'Tempo in BPM (e.g. 120, 128.5).' }
              },
              required: ['bpm']
            }
          },
          {
            name: 'set_track_volume',
            description: 'Sets the volume fader level for a track in Bitwig Studio.',
            inputSchema: {
              type: 'object',
              properties: {
                track_index: { type: 'number', description: 'The 0-based index of the track (0 to 15).' },
                volume: { type: 'number', description: 'Volume level from 0.0 (silent) to 1.0 (maximum).' }
              },
              required: ['track_index', 'volume']
            }
          },
          {
            name: 'set_track_pan',
            description: 'Sets the panning position for a track in Bitwig Studio.',
            inputSchema: {
              type: 'object',
              properties: {
                track_index: { type: 'number', description: 'The 0-based index of the track (0 to 15).' },
                pan: { type: 'number', description: 'Pan position from 0.0 (full left) to 1.0 (full right), 0.5 is center.' }
              },
              required: ['track_index', 'pan']
            }
          },
          {
            name: 'set_track_mute',
            description: 'Mutes or unmutes a track in Bitwig Studio.',
            inputSchema: {
              type: 'object',
              properties: {
                track_index: { type: 'number', description: 'The 0-based index of the track (0 to 15).' },
                mute: { type: 'boolean', description: 'True to mute, false to unmute.' }
              },
              required: ['track_index', 'mute']
            }
          },
          {
            name: 'set_track_solo',
            description: 'Solos or unsolos a track in Bitwig Studio.',
            inputSchema: {
              type: 'object',
              properties: {
                track_index: { type: 'number', description: 'The 0-based index of the track (0 to 15).' },
                solo: { type: 'boolean', description: 'True to solo, false to unsolo.' }
              },
              required: ['track_index', 'solo']
            }
          },
          {
            name: 'set_track_arm',
            description: 'Arms or disarms a track for recording in Bitwig Studio.',
            inputSchema: {
              type: 'object',
              properties: {
                track_index: { type: 'number', description: 'The 0-based index of the track (0 to 15).' },
                arm: { type: 'boolean', description: 'True to arm for recording, false to disarm.' }
              },
              required: ['track_index', 'arm']
            }
          },
          {
            name: 'launch_scene',
            description: 'Launches a scene by its index in Bitwig Studio.',
            inputSchema: {
              type: 'object',
              properties: {
                scene_index: { type: 'number', description: 'The 0-based index of the scene to launch.' }
              },
              required: ['scene_index']
            }
          },
          {
            name: 'undo',
            description: 'Performs the Undo action in Bitwig Studio.',
            inputSchema: { type: 'object', properties: {} }
          },
          {
            name: 'redo',
            description: 'Performs the Redo action in Bitwig Studio.',
            inputSchema: { type: 'object', properties: {} }
          },
          {
            name: 'create_audio_track',
            description: 'Creates a new audio track in Bitwig Studio at the specified position.',
            inputSchema: {
              type: 'object',
              properties: {
                position: { type: 'number', description: 'The index position to insert the track (use -1 to append at the end).' }
              }
            }
          },
          {
            name: 'create_instrument_track',
            description: 'Creates a new instrument track in Bitwig Studio at the specified position.',
            inputSchema: {
              type: 'object',
              properties: {
                position: { type: 'number', description: 'The index position to insert the track (use -1 to append at the end).' }
              }
            }
          },
          {
            name: 'set_track_name',
            description: 'Renames a track in Bitwig Studio.',
            inputSchema: {
              type: 'object',
              properties: {
                track_index: { type: 'number', description: 'The 0-based index of the track (0 to 15).' },
                name: { type: 'string', description: 'The new name of the track.' }
              },
              required: ['track_index', 'name']
            }
          }
        ]
      };
    } else if (request.method === 'tools/call') {
      try {
        result = await executeTool(request.params.name, request.params.arguments);
      } catch (toolError) {
        error = { code: -32603, message: toolError.message };
      }
    } else {
      error = { code: -32601, message: `Method not found: ${request.method}` };
    }

    sendResponse(request.id, result, error);
  } catch (e) {
    debugLog(`Request parse error: ${e.message}`);
  }
}

function sendResponse(id, result, error) {
  const response = { jsonrpc: '2.0', id };
  if (error) {
    response.error = error;
  } else {
    response.result = result;
  }
  process.stdout.write(JSON.stringify(response) + '\n');
}

debugLog('Bitwig MCP Server initialized and ready.');
