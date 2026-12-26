import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { reasons, type Reason, type Session } from './api'
import { reasonName, type Text } from './text'

export type DecisionProps = {
  session: Session
  t: Text
  cancel: () => void
  finish: (error?: unknown) => void
}

export function useModal() {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])
  return dialog
}

export function useSubmission(finish: DecisionProps['finish']) {
  const pending = useRef(false)
  const [saving, setSaving] = useState(false)
  // Replacing the dialog revokes its callback, even if the server can
  // still commit the pending write. Never retry it on another editor.
  useLayoutEffect(
    () => () => {
      pending.current = false
    },
    [],
  )
  async function perform(action: () => Promise<unknown>) {
    if (pending.current) return
    pending.current = true
    setSaving(true)
    try {
      await action()
    } catch (error) {
      if (pending.current) finish(error)
      return
    }
    if (pending.current) finish()
  }
  return { saving, perform }
}

export function ReasonField({
  t,
  budget = false,
  saving,
  reason,
  setReason,
}: {
  t: Text
  budget?: boolean
  saving: boolean
  reason: Reason | ''
  setReason: (value: Reason | '') => void
}) {
  return (
    <label>
      {t('Reason', '变更原因')}
      <select
        required
        value={reason}
        disabled={saving}
        onChange={(e) => setReason(e.target.value as Reason | '')}
      >
        <option value="">{t('Select a reason', '请选择原因')}</option>
        {reasons.map((r) => (
          <option key={r} value={r}>
            {reasonName(t, r, budget)}
          </option>
        ))}
      </select>
    </label>
  )
}
