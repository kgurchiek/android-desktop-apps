import lib from '../lib.js';
import config from './config.json' with { type: 'json' };

let devices = (await lib.getDevices()).filter(a => a.status == 'device');
if (devices.length == 0) {
    console.error('No connected devices could be found, make sure your device is connected with adb first.')
    process.exit();
}

let displayInfo = (await lib.getDisplays())[1]?.DisplayInfo;
if (displayInfo == null) {
    console.error('Only one display could be found. Are you sure your device is connected to an external monitor?')
    process.exit();
}

if (config.density != null) await lib.setDensity(displayInfo.displayId, config.density);
let resolution = displayInfo.real.split(' x ').map(a => parseInt(a));
resolution = { width: resolution[0], height: resolution[1] };

let promises = [];
for (let app of config.apps) {
    promises.push((async () => {
        if (app.abs == null) {
            if (app.rel == null) {
                console.error(`Must specify either relative (rel) or absolute (abs) coordinates in app config for ${app.name}`);
                process.exit();
            }

            app.abs = {};
            if (app.abs.x1 == null) app.abs.x1 = Math.round(app.rel.x1 * resolution.width);
            if (app.abs.x2 == null) app.abs.x2 = Math.round(app.rel.x2 * resolution.width);
            if (app.abs.y1 == null) app.abs.y1 = Math.round(app.rel.y1 * resolution.height);
            if (app.abs.y2 == null) app.abs.y2 = Math.round(app.rel.y2 * resolution.height);
        }
        for (let item of ['x1', 'x2', 'y1', 'y2']) if (app.abs[item] == null) {
            console.error(`Missing ${item} value in config for ${app.name}`);
            process.exit();
        }

        let pkg = app.activity || app.name;
        await lib.startActivity(displayInfo.displayId, pkg, false);
        let taskId = await lib.getTaskId(displayInfo.displayId, app.name);
        if (taskId == null) throw new Error(`Couldn't find package ${pkg} on display ${displayInfo.displayId}`);
        for (let i = 0; i < 10; i++) { // make sure the windows don't resize themselves
            await lib.resizeTask(taskId, app.abs.x1, app.abs.y1, app.abs.x2, app.abs.y2);
            await new Promise(res => setTimeout(res, 1000));
        }
    })());
}
await Promise.all(promises);