'use client';
import { useEffect, useState } from 'react';
import { BubblePicker } from '@/components/bubble-picker';
import { SwitchRow } from '@/components/hub/setting-switch';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { Voice } from '@/hooks/use-voice';

type Devices = { microphone: MediaDeviceInfo[]; speaker: MediaDeviceInfo[] };
const NONE: Devices = { microphone: [], speaker: [] };

/** The devices the browser tells of. It names none before a microphone was allowed. */
async function listDevices(): Promise<Devices> {
  const all = (await navigator.mediaDevices?.enumerateDevices()) ?? [];
  // The browser's own "default" entry repeats a device that is listed anyway.
  const named = all.filter(
    (d) =>
      d.label &&
      d.deviceId &&
      !['default', 'communications'].includes(d.deviceId),
  );
  return {
    microphone: named.filter((d) => d.kind === 'audioinput'),
    // Not every browser lets a page choose where it plays.
    speaker:
      'setSinkId' in HTMLMediaElement.prototype
        ? named.filter((d) => d.kind === 'audiooutput')
        : [],
  };
}
const PICKERS = [
  { kind: 'microphone', label: 'Microphone' },
  { kind: 'speaker', label: 'Speaker or headphones' },
] as const;

/** How this device takes part in voice. It changes nothing for anyone else. */
export function VoiceSettings({
  voice,
  onClose,
}: {
  voice: Voice;
  onClose: () => void;
}) {
  const [devices, setDevices] = useState(NONE);
  useEffect(() => {
    let open = true;
    const read = () =>
      void listDevices()
        .then((found) => {
          if (open) setDevices(found);
        })
        .catch(() => undefined);
    read();
    navigator.mediaDevices?.addEventListener('devicechange', read);
    return () => {
      open = false;
      navigator.mediaDevices?.removeEventListener('devicechange', read);
    };
  }, []);
  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="action-dialog voice-settings">
        <DialogHeader>
          <DialogTitle>Voice settings</DialogTitle>
          <DialogDescription>
            These are for this device. Changing one turns your microphone off.
          </DialogDescription>
        </DialogHeader>
        <SwitchRow
          label="Hold to talk"
          note="Your microphone is on only while you hold the button, or Space on a keyboard."
          on={voice.hold}
          onChange={voice.setHold}
        />
        {PICKERS.map(
          ({ kind, label }) =>
            devices[kind].length > 0 && (
              <BubblePicker
                key={kind}
                label={label}
                kind="plain"
                options={[
                  { value: '', label: 'This device’s choice' },
                  ...devices[kind].map((d) => ({
                    value: d.deviceId,
                    label: d.label,
                  })),
                ]}
                value={voice.devices[kind]}
                onChange={(id) => voice.pick(kind, id)}
              />
            ),
        )}
        {!devices.microphone.length && (
          <p className="hint">
            To choose a microphone here, turn yours on once. The browser names
            no device before that.
          </p>
        )}
        <div className="actions">
          <button type="button" className="secondary" onClick={onClose}>
            Done
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
