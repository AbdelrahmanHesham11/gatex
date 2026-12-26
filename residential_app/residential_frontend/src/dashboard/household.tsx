import { api } from '../lib/api';
import { useFormat } from '../lib/format';
import { changeName, relationName } from '../lib/labels';
import { useLook } from '../lib/language';
import { canManage, useMe } from '../lib/me';
import { useAction } from '../lib/query';
import type { HouseholdRequest } from '../lib/types';
import { Avatar, Fact, Header, Phone } from '../ui/kit';
import { Compare } from './changes';
import { Decide, Outcome, Queue, type Answer } from './queue';

export function Household() {
  const { t } = useLook();
  return (
    <>
      <Header title={t('Household members', 'أفراد الأسرة')} about={t('Family, staff and drivers that residents add or change', 'العائلة والعمالة والسائقون الذين يضيفهم السكان أو يعدلون بياناتهم')} />
      <Queue<HouseholdRequest> path="household-requests" row={(r) => ({ title: r.name, about: `${r.unit} · ${changeName(r.kind, t)}`, before: <Avatar name={r.name} photo={r.photo_file_id} /> })} detail={(r) => <Detail r={r} />} />
    </>
  );
}
function Detail({ r }: { r: HouseholdRequest }) {
  const { t } = useLook();
  const f = useFormat(), me = useMe();
  const decide = useAction((a: Answer) => api('POST', `/household-requests/${r.id}/decide`, a), t('Saved. The resident was told.', 'تم الحفظ وإبلاغ الساكن.'));
  const passes = (on: boolean | null) => (on ? t('Can create guest passes', 'يمكنه إنشاء تصاريح زوار') : t("Can't create guest passes", 'لا يمكنه إنشاء تصاريح زوار'));
  return (
    <>
      <div className="row"><Avatar name={r.name} photo={r.photo_file_id} /><div className="grow"><h2>{r.name}</h2><p className="muted small">{changeName(r.kind, t)} · {f.when(r.created_at)}</p></div></div>
      <dl className="facts">
        <Fact name={t('Apartment', 'الشقة')}>{r.unit}</Fact><Fact name={t('Asked by', 'مقدم الطلب')}>{r.asked_by}</Fact><Fact name={t('Relationship', 'صلة القرابة')}>{relationName(r.relationship, t)}</Fact>
        <Fact name={t('Number', 'الرقم')}>{r.contract_mobile && <Phone number={r.contract_mobile} />}</Fact>{r.kind === 'new_member' && <Fact name={t('Guest passes', 'تصاريح الزوار')}>{passes(r.can_create_passes)}</Fact>}
      </dl>
      {r.kind === 'pass_access' ? <p className="note">{passes(r.new_can_create_passes)}</p>
        : r.kind !== 'new_member' && <Compare kind={r.kind} before={r.old_value} after={r.new_value} oldPhoto={r.photo_file_id} newPhoto={r.new_file_id} />}
      {r.status === 'waiting' ? <Decide flow="household" allowed={canManage(me, 'household')} busy={decide.isPending} error={decide.error} onAnswer={decide.mutate} /> : <Outcome r={r} />}
    </>
  );
}
