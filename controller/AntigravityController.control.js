loadAPI(18);

// Define the controller details
host.defineController("Antigravity", "Gemini Controller Bridge", "1.0", "15bca7e8-7822-4a0b-8f1b-53c8bc82dcf0", "Antigravity Agent");

// Define MIDI ports (none needed as this is a network controller)
host.defineMidiPorts(0, 0);

var transport;
var application;
var trackBank;
var oscConnection;
var cursorTrack;
var cursorDevice;
var remoteControls;

function init() {
    println("Initializing Gemini Controller Bridge...");

    // Get core interfaces
    transport = host.createTransport();
    application = host.createApplication();
    
    // Create a bank of 64 tracks, 0 sends, 8 scenes
    trackBank = host.createMainTrackBank(64, 0, 8);

    // Create cursor track, cursor device, and remote controls
    cursorTrack = host.createCursorTrack("AntigravityCursorTrack", "Antigravity Cursor Track", 0, 0, false);
    cursorDevice = cursorTrack.createCursorDevice("AntigravityCursorDevice", "Antigravity Cursor Device", 0, CursorDeviceFollowMode.FIRST_DEVICE);
    remoteControls = cursorDevice.createCursorRemoteControlsPage("AntigravityRemoteControls", 8, "");

    // Set up OSC Module
    var osc = host.getOscModule();
    var addressSpace = osc.createAddressSpace();

    // Register OSC transport receiver methods
    addressSpace.registerMethod("/transport/play", "*", "Starts playback", function(message) {
        println("OSC: Play");
        transport.play();
    });

    addressSpace.registerMethod("/transport/stop", "*", "Stops playback", function(message) {
        println("OSC: Stop");
        transport.stop();
    });

    addressSpace.registerMethod("/transport/record", "*", "Toggles recording", function(message) {
        println("OSC: Record");
        transport.record();
    });

    addressSpace.registerMethod("/transport/toggle_loop", "*", "Toggles loop", function(message) {
        println("OSC: Toggle Loop");
        transport.isArrangerLoopEnabled().toggle();
    });

    addressSpace.registerMethod("/transport/set_tempo", "*", "Sets the tempo in BPM", function(connection, message) {
        var bpm = message.getFloat(0);
        println("OSC: Set Tempo to " + bpm + " BPM");
        transport.tempo().value().setRaw(bpm);
    });

    // Register OSC track control methods
    addressSpace.registerMethod("/track/volume", "*", "Sets track volume", function(connection, message) {
        var idx = message.getInt(0);
        var vol = message.getFloat(1);
        println("OSC: Set Track " + idx + " volume to " + vol);
        if (idx >= 0 && idx < 64) {
            trackBank.getItemAt(idx).volume().set(vol);
        }
    });

    addressSpace.registerMethod("/track/pan", "*", "Sets track pan", function(connection, message) {
        var idx = message.getInt(0);
        var pan = message.getFloat(1);
        println("OSC: Set Track " + idx + " pan to " + pan);
        if (idx >= 0 && idx < 64) {
            trackBank.getItemAt(idx).pan().set(pan);
        }
    });

    addressSpace.registerMethod("/track/mute", "*", "Mutes/unmutes track", function(connection, message) {
        var idx = message.getInt(0);
        var mute = message.getInt(1); // 1 = true, 0 = false
        println("OSC: Set Track " + idx + " mute to " + mute);
        if (idx >= 0 && idx < 64) {
            trackBank.getItemAt(idx).mute().set(mute === 1);
        }
    });

    addressSpace.registerMethod("/track/solo", "*", "Solos/unsolos track", function(connection, message) {
        var idx = message.getInt(0);
        var solo = message.getInt(1); // 1 = true, 0 = false
        println("OSC: Set Track " + idx + " solo to " + solo);
        if (idx >= 0 && idx < 64) {
            trackBank.getItemAt(idx).solo().set(solo === 1);
        }
    });

    addressSpace.registerMethod("/track/arm", "*", "Arms/disarms track", function(connection, message) {
        var idx = message.getInt(0);
        var arm = message.getInt(1); // 1 = true, 0 = false
        println("OSC: Set Track " + idx + " arm to " + arm);
        if (idx >= 0 && idx < 64) {
            trackBank.getItemAt(idx).arm().set(arm === 1);
        }
    });

    // Scene launching
    addressSpace.registerMethod("/scene/launch", "*", "Launches a scene", function(connection, message) {
        var sceneIdx = message.getInt(0);
        println("OSC: Launch Scene " + sceneIdx);
        trackBank.sceneBank().getItemAt(sceneIdx).launch();
    });

    // Undo / Redo
    addressSpace.registerMethod("/application/undo", "*", "Undo action", function(connection, message) {
        println("OSC: Undo");
        application.undo();
    });

    addressSpace.registerMethod("/application/redo", "*", "Redo action", function(connection, message) {
        println("OSC: Redo");
        application.redo();
    });

    addressSpace.registerMethod("/application/create_audio_track", "*", "Creates an audio track", function(connection, message) {
        var pos = message.getInt(0);
        println("OSC: Create Audio Track at " + pos);
        application.createAudioTrack(pos);
    });

    addressSpace.registerMethod("/application/create_instrument_track", "*", "Creates an instrument track", function(connection, message) {
        var pos = message.getInt(0);
        println("OSC: Create Instrument Track at " + pos);
        application.createInstrumentTrack(pos);
    });

    addressSpace.registerMethod("/track/name", "*", "Sets track name", function(connection, message) {
        var idx = message.getInt(0);
        var name = message.getString(1);
        println("OSC: Set Track " + idx + " name to " + name);
        if (idx >= 0 && idx < 64) {
            trackBank.getItemAt(idx).name().set(name);
        }
    });

    addressSpace.registerMethod("/device/select_track", "*", "Selects track for device control", function(connection, message) {
        var idx = message.getInt(0);
        println("OSC: Selecting track " + idx + " for device control");
        if (idx >= 0 && idx < 64) {
            cursorTrack.selectChannel(trackBank.getItemAt(idx));
        }
    });

    addressSpace.registerMethod("/device/parameter/set", "*", "Sets parameter value", function(connection, message) {
        var paramIdx = message.getInt(0);
        var val = message.getFloat(1);
        println("OSC: Set Parameter " + paramIdx + " to " + val);
        if (paramIdx >= 0 && paramIdx < 8) {
            remoteControls.getParameter(paramIdx).set(val);
        }
    });

    addressSpace.registerMethod("/application/request_state", "*", "Requests current state", function(message) {
        println("OSC: Requesting state updates...");
        for (var i = 0; i < 64; i++) {
            var track = trackBank.getItemAt(i);
            sendOSC("/track/" + i + "/exists", track.exists().get() ? 1 : 0);
            sendOSC("/track/" + i + "/name", String(track.name().get()));
            sendOSC("/track/" + i + "/type", String(track.trackType().get()));
            sendOSC("/track/" + i + "/volume", parseFloat(track.volume().get()));
            sendOSC("/track/" + i + "/pan", parseFloat(track.pan().get()));
            sendOSC("/track/" + i + "/mute", track.mute().get() ? 1 : 0);
            sendOSC("/track/" + i + "/solo", track.solo().get() ? 1 : 0);
            sendOSC("/track/" + i + "/arm", track.arm().get() ? 1 : 0);
        }
    });

    // Start UDP Receiver Server on Port 9000
    osc.createUdpServer(9000, addressSpace);
    println("OSC Server started on UDP port 9000");

    // Connect to Node.js MCP server on Port 9001 to send feedback
    oscConnection = osc.connectToUdpServer("127.0.0.1", 9001, null);
    println("OSC Connection opened to 127.0.0.1:9001");

    // Register observers and send initial states to Node.js
    setupObservers();
}

function setupObservers() {
    // 1. Transport Observers
    transport.isPlaying().addValueObserver(function(isPlaying) {
        sendOSC("/status/playing", isPlaying ? 1 : 0);
    });

    transport.tempo().value().addRawValueObserver(function(tempo) {
        sendOSC("/status/tempo", parseFloat(tempo));
    });

    transport.isArrangerLoopEnabled().addValueObserver(function(loop) {
        sendOSC("/status/loop", loop ? 1 : 0);
    });

    // 2. Track Observers (for 16 tracks in bank)
    function setupTrackObserver(index) {
        var track = trackBank.getItemAt(index);
        
        track.exists().addValueObserver(function(exists) {
            sendOSC("/track/" + index + "/exists", exists ? 1 : 0);
        });

        track.name().addValueObserver(function(name) {
            sendOSC("/track/" + index + "/name", String(name));
        });

        track.trackType().addValueObserver(function(type) {
            sendOSC("/track/" + index + "/type", String(type));
        });

        track.volume().addRawValueObserver(function(vol) {
            sendOSC("/track/" + index + "/volume", parseFloat(vol));
        });

        track.pan().addRawValueObserver(function(pan) {
            sendOSC("/track/" + index + "/pan", parseFloat(pan));
        });

        track.mute().addValueObserver(function(mute) {
            sendOSC("/track/" + index + "/mute", mute ? 1 : 0);
        });

        track.solo().addValueObserver(function(solo) {
            sendOSC("/track/" + index + "/solo", solo ? 1 : 0);
        });

        track.arm().addValueObserver(function(arm) {
            sendOSC("/track/" + index + "/arm", arm ? 1 : 0);
        });
    }

    for (var i = 0; i < 64; i++) {
        setupTrackObserver(i);
    }

    // Register observers for remote control parameters
    setupRemoteControlsObservers();
}

function setupRemoteControlsObservers() {
    for (var i = 0; i < 8; i++) {
        (function(index) {
            var param = remoteControls.getParameter(index);
            param.markInterested();
            
            param.name().addValueObserver(function(name) {
                sendOSC("/device/parameter/" + index + "/name", String(name));
            });
            
            param.value().addRawValueObserver(function(value) {
                sendOSC("/device/parameter/" + index + "/value", parseFloat(value));
            });
        })(i);
    }
}

function sendOSC(address, value) {
    if (oscConnection) {
        try {
            if (typeof value === 'number') {
                var isFloat = address.indexOf("volume") !== -1 || 
                              address.indexOf("pan") !== -1 || 
                              address.indexOf("tempo") !== -1 ||
                              address.indexOf("parameter") !== -1;
                if (isFloat) {
                    oscConnection.sendMessage(address, java.lang.Float.valueOf(value));
                } else {
                    oscConnection.sendMessage(address, java.lang.Integer.valueOf(value));
                }
            } else {
                oscConnection.sendMessage(address, value);
            }
        } catch (e) {
            println("Error sending OSC: " + e);
        }
    }
}

function exit() {
    println("Gemini Controller Bridge closed.");
}

// reload: 1780149516654