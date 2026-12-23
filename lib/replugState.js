'use strict';
// Tracks a charge in Full Capacity mode, to know when the charger is reconnected after having been used on battery.
//   idle:      nothing to track, or Full Capacity was selected on battery and has not been charged yet
//   plugged:   Full Capacity with the charger connected
//   unplugged: the charger was disconnected after that
export function nextReplugState(state, chargingMode, online) {
    if (chargingMode !== 'ful')
        return {state: 'idle', restore: false};
    if (online)
        return state === 'unplugged' ? {state: 'idle', restore: true} : {state: 'plugged', restore: false};
    return {state: state === 'plugged' ? 'unplugged' : state, restore: false};
}
