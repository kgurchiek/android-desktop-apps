import events from 'node:events';
import childProcess from 'node:child_process';

export function parseDisplayInfo(data, parseType = null) {
    let parsed = [];
    if (parseType == 'string') parsed = '';
    let escaped = false;
    for (let i = 0; i < data.length; i++) {
        let char = data[i];
        if (!escaped) {
            if (parseType != 'string') {
                let type;
                if (data[i] == '"') type = 'string';
                if (data[i] == '[') type = 'array';
                if (data[i] == '{') type = 'object';
    
                if (type != undefined) {
                    let id = Math.floor(Math.random() * 1000);
                    let response = parseDisplayInfo(data.slice(i + 1), type);
                    if (Array.isArray(response.data)) response.data = response.data.map(a => typeof a == 'string' ? a.trim() : a).filter(a => a !== '');
                    if (type == 'string') response.data = `"${response.data}"`;
                    if (type == 'object') {
                        let obj = { _flags: [] };
                        for (let i = 0; i < response.data.length; i++) {
                            let item = response.data[i];
                            if (typeof item == 'string' && item.startsWith('"')) {
                                obj._flags.push(item);
                                continue;
                            }

                            let key, value;
                            if (item.includes('=')) {
                                let index = item.indexOf('=');
                                key = item.slice(0, index);
                                if (index != -1) value = item.slice(index + 1);
                            } else if (item.includes(' ')) {
                                let index = item.indexOf(' ');
                                key = item.slice(0, index);
                                value = item.slice(index + 1);
                            }
                            if ([undefined, ''].includes(value)) {
                                let next = response.data[i + 1];
                                if (typeof next != 'undefined' && (typeof next != 'string' || next.startsWith('"'))) {
                                    i++;
                                    key = item;
                                    value = next;
                                } else if (key == null) {
                                    obj._flags.push(item);
                                    continue;
                                }
                            }
                            if (typeof response.data[i + 1] == 'object' && !Array.isArray(response.data[i + 1])) {
                                i++;
                                value = response.data[i];
                            }
                            obj[key] = value;
                        }
                        if (obj._flags.length == 0) delete obj._flags;
                        parsed.push(obj);
                    } else if ([null, 'array', 'object'].includes(parseType)) parsed.push(response.data);
                    
                    i += response.index + 1;
                    continue;
                }
            }

            switch (char) {
                case '\\': {
                    escaped = true;
                    continue;
                }
                case ',': {
                    if ([null, 'array', 'object'].includes(parseType)) parsed.push('');
                    continue;
                }
                case '"': {
                    // only reached when already in a string
                    return { data: parsed, index: i };
                    break;
                }
                case ']': {
                    return { data: parsed, index: i };
                    break;
                }
                case '}': {
                    return { data: parsed, index: i };
                    break;
                }
            }
        }
        switch (parseType) {
            case null: {
                if (parsed.length == 0) parsed.push(char);
                else parsed[parsed.length - 1] += char;
                break;
            }
            case 'string': {
                parsed += char;
                break;
            }
            case 'array': {
                if (parsed.length == 0) parsed.push(char);
                else parsed[parsed.length - 1] += char;
                break;
            }
            case 'object': {
                if (parsed.length == 0) parsed.push(char);
                else parsed[parsed.length - 1] += char;
                break;
            }
        }
        escaped = false;
    }
    return { data: parsed.map(a => typeof a == 'string' ? a.trim() : a).filter(a => a !== ''), index: data.length - 1 };
}

export async function getDisplays() {
    let displays;
    let adb = childProcess.spawn('adb', ['shell', 'cmd', 'display', 'get-displays']);
    adb.stdout.on('data', data => displays = data.toString());
    adb.stderr.on('data', data => console.error(data.toString()));
    let [code] = await events.once(adb, 'exit');
    displays = displays.replace('Displays:\n', '').split('\n').filter(a => a != '').map(display => {
        let displayInfo = `{${display.slice(display.indexOf(':') + 1).trim()}}`;
        return parseDisplayInfo(displayInfo).data[0];
    });
    return displays;
}

export async function getDevices() {
    let devices;
    let adb = childProcess.spawn('adb', ['devices']);
    adb.stdout.on('data', data => devices = data.toString());
    adb.stderr.on('data', data => console.error(data.toString()));
    await events.once(adb, 'exit');
    devices = devices.split('\n').slice(1).filter(a => a.trim() !== '').map(a => {
        let [device, status] = a.split('\t').map(b => b.trim());
        return { device, status };
    });
    return devices;
}

export async function getDensity(displayId) {
    let density;
    let adb = childProcess.spawn('adb', ['shell', 'wm', 'density', '-d', displayId]);
    adb.stdout.on('data', data => density = data.toString());
    adb.stderr.on('data', data => console.error(data.toString()));
    await events.once(adb, 'exit');
    return parseFloat(density.slice(density.indexOf(':') + 2));
}

export async function setDensity(displayId, density) {
    let adb = childProcess.spawn('adb', ['shell', 'wm', 'density', density, '-d', displayId]);
    adb.stderr.on('data', data => console.error(data.toString()));
    await events.once(adb, 'exit');
}

export async function startActivity(displayId, pkg, forceStart = true) {
    let adb = childProcess.spawn('adb', ['shell', 'am', 'start-activity', '--display', displayId, '--windowingMode', 5, forceStart ? '-S' : null, '-W', pkg].filter(a => a !== null));
    adb.stderr.on('data', data => console.error(data.toString()));
    await events.once(adb, 'exit');
}

export async function getTaskId(displayId, pkg) {
    let output = '';
    let adb = childProcess.spawn('adb', ['shell', 'dumpsys', 'activity', 'activities']);
    adb.stdout.on('data', data => output += data.toString());
    adb.stderr.on('data', data => console.error(data.toString()));
    let [code] = await events.once(adb, 'exit');

    output = output.split('\n');
    let indexes = [];
    for (let i = 0; i < output.length; i++) if (!output[i].startsWith(' ') && output[i] != '') indexes.push(i);
    indexes.push(output.length);
    let displays = [];
    for (let i = 1; i < indexes.length; i++) displays.push(output.slice(indexes[i - 1], indexes[i]));
    let tasks = displays.find(a => a[0].startsWith(`Display #${displayId}`)).slice(1);
    for (let line of tasks.map(a => a.trim())) if (line.startsWith('* Task{') && line.includes(pkg)) return line.slice(line.indexOf('#') + 1, line.indexOf(' ', line.indexOf('#')));
    return null;
}

export async function resizeTask(taskId, x1, y1, x2, y2) {
    let adb = childProcess.spawn('adb', ['shell', 'am', 'task', 'resize', taskId, x1, y1, x2, y2]);
    adb.stderr.on('data', data => console.error(data.toString()));
    await events.once(adb, 'exit');
}

export default {
    parseDisplayInfo,
    getDisplays,
    getDevices,
    getDensity,
    setDensity,
    startActivity,
    getTaskId,
    resizeTask
};