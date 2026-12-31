import { api } from '../lib/api';
import { changeName, relationName } from '../lib/labels';
import { useLook } from '../lib/language';
import { canManage, useMe } from '../lib/me';
import { useAction } from '../lib/query';
import type { HouseholdRequest } from '../lib/types';
import { Avatar, Card, Fact, Header, Phone } from '../ui/kit';
import { Compare } from './changes';
import { Decide, Queue, StatusTag, Story, type Answer } from './queue';

export function Household() {
  const { t } = useLook();
  return <Queue<HouseholdRequest> path="household-requests" title={t('Household members', 'أفراد الأسرة')} about={t('Family, staff and drivers that residents add or change', 'العائلة والعمالة والسائقون الذين يضيفهم السكان أو يعدلون بياناتهم')}
    search={t('Name or apartment', 'الاسم أو الشقة')} cols="1.3fr .8fr 1fr 1.2fr" head={[t('Person', 'الشخص'), t('Apartment', 'الشقة'), t('Request', 'الطلب'), t('Asked by', 'مقدم الطلب')]}
    row={(r) => ({ name: r.name, about: relationName(r.relationship, t), photo: r.photo_file_id, cells: [r.unit, changeName(r.kind, t), r.asked_by ?? '—'] })} detail={(r, back) => <Detail key={r.id} r={r} back={back} />} />;
}
function Detail({ r, back }: { r: HouseholdRequest; back: { label: string; onClick: () => void } }) {
  const { t } = useLook();
  const me = useMe();
  const decide = useAction((a: Answer) => api('POST', `/household-requests/${r.id}/decide`, a), t('Saved. The resident was told.', 'تم الحفظ وإبلاغ الساكن.'));
  const passes = (on: boolean | null) => (on ? t('Can create guest passes', 'يمكنه إنشاء تصاريح زوار') : t("Can't create guest passes", 'لا يمكنه إنشاء تصاريح زوار'));
  return (
    <>
      <Header back={back} title={r.name} before={<Avatar name={r.name} photo={r.photo_file_id} size="big" />} tag={<StatusTag r={r} />} about={`${r.unit} · ${changeName(r.kind, t)}`} />
      <div className="cols">
        <div>
          {r.kind === 'pass_access' ? <Card title={t('What changes', 'ما الذي يتغير')}><p className="strong">{passes(r.new_can_create_passes)}</p></Card>
            : r.kind !== 'new_member' && <Compare kind={r.kind} before={r.old_value} after={r.new_value} oldPhoto={r.photo_file_id} newPhoto={r.new_file_id} />}
          <Card title={r.kind === 'new_member' ? t('New member', 'فرد جديد') : t('Member', 'الفرد')}>
            <dl className="facts">
              <Fact name={t('Name', 'الاسم')}>{r.name}</Fact><Fact name={t('Relationship', 'صلة القرابة')}>{relationName(r.relationship, t)}</Fact><Fact name={t('Mobile', 'الموبايل')}>{r.contract_mobile && <Phone number={r.contract_mobile} />}</Fact>
              <Fact name={t('Apartment', 'الشقة')}>{r.unit}</Fact><Fact name={t('Asked by', 'مقدم الطلب')}>{r.asked_by}</Fact>{r.kind === 'new_member' && <Fact name={t('Guest passes', 'تصاريح الزوار')}>{passes(r.can_create_passes)}</Fact>}
            </dl>
          </Card>
        </div>
        <div>
          {r.status === 'waiting' && <Decide flow="household" allowed={canManage(me, 'household')} busy={decide.isPending} error={decide.error} onAnswer={decide.mutate}
            about={r.kind === 'new_member' ? t('After you approve, this person joins the apartment and can sign in to the app with this number.', 'بعد القبول ينضم هذا الشخص إلى الشقة ويمكنه دخول التطبيق بهذا الرقم.') : t('The change works as soon as you approve.', 'يسري التعديل فور قبولك.')} />}
          <Story r={r} sentBy={r.asked_by} />
        </div>
      </div>
    </>
  );
}
