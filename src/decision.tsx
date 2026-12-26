import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { HttpError, reasons, type Reason, type Session } from './api'
import { reasonName, type Text } from './text'

export type DecisionResult =
  { kind: 'saved' | 'unconfirmed' } | { kind: 'rejected' | 'review'; error: unknown }

export type DecisionProps = {
  session: Session
  t: Text
  cancel: () => void
  finish: (result: DecisionResult) => void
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
      if (!pending.current) return
      // Timeouts, invalid replies and server failures may hide a commit.
      const rejected =
        error instanceof HttpError && [400, 401, 403, 404, 409, 412, 429].includes(error.status)
      finish(rejected ? { kind: 'rejected', error } : { kind: 'unconfirmed' })
      return
    }
    if (pending.current) finish({ kind: 'saved' })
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
