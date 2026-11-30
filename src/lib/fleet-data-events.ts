'use client';

const fleetDataChangedEvent = 'fleet-tracker:data-changed';
let sharedChannel: BroadcastChannel | null = null;
let subscriberCount = 0;

function getSharedChannel() {
  if (typeof BroadcastChannel === 'undefined') return null;
  sharedChannel ??= new BroadcastChannel(fleetDataChangedEvent);
  return sharedChannel;
}

export function announceFleetDataChanged() {
  window.dispatchEvent(new Event(fleetDataChangedEvent));
  if (typeof BroadcastChannel === 'undefined') return;

  const channel = sharedChannel ?? new BroadcastChannel(fleetDataChangedEvent);
  channel.postMessage(null);
  if (channel !== sharedChannel) channel.close();
}

export function subscribeToFleetDataChanges(onChange: () => void) {
  window.addEventListener(fleetDataChangedEvent, onChange);
  const channel = getSharedChannel();
  if (!channel) {
    return () => window.removeEventListener(fleetDataChangedEvent, onChange);
  }

  subscriberCount += 1;
  channel.addEventListener('message', onChange);
  let subscribed = true;

  return () => {
    if (!subscribed) return;
    subscribed = false;
    window.removeEventListener(fleetDataChangedEvent, onChange);
    channel.removeEventListener('message', onChange);
    subscriberCount -= 1;
    if (subscriberCount === 0 && sharedChannel === channel) {
      channel.close();
      sharedChannel = null;
    }
  };
}
