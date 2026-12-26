import { useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { refresh, useGet, useHome } from '@/lib/data';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/settings';
import { brown, useTheme } from '@/lib/theme';
import type { Fee, Unit } from '@/lib/types';
import { ltr } from '@/lib/words';
import { Card, Empty, Group, Note, Row, Tag } from '@/ui/basics';
import { Load, Screen } from '@/ui/screen';
import { Text } from '@/ui/text';
import { useOffice } from '@/features/contact';

export default function Fees() {
  const t = useT();
  const { unitId } = useLocalSearchParams<{ unitId: string }>();
  const { staff } = useHome();
  const fees = useGet<{ fees: Fee[] }>(staff ? null : `/v1/fees?unit_id=${unitId}`);
  const unit = useGet<Unit>(`/v1/units/${unitId}`);
  if (staff) return <Screen><Empty icon="lock" title={t.notForYou} /></Screen>;
  return (
    <Screen onRefresh={() => refresh('/v1/fees')}>
      <Load of={fees}>{({ fees }) => <List fees={fees} unit={unit.data} />}</Load>
    </Screen>
  );
}

function List({ fees, unit }: { fees: Fee[]; unit?: Unit }) {
  const t = useT();
  const c = useTheme();
  const f = useFormat(unit?.compound.timezone);
  const { hours } = useOffice();
  const currency = unit?.compound.currency ?? 'EGP';
  const open = fees.filter((x) => Number(x.remaining) > 0).reverse();
  const paid = fees.filter((x) => Number(x.remaining) <= 0);
  return (
    <>
      {open.map((x) => {
        const late = x.due_on.slice(0, 10) < f.today;
        return (
          <View key={x.id} accessible style={styles.due}>
            <Text kind="tag" color={late ? '#FFC9BF' : brown.text2}>{late ? t.overdue(f.shortDate(x.due_on)) : t.dueBy(f.shortDate(x.due_on))}</Text>
            <Text kind="heading" color={brown.text}>{t.feeOf(f.monthName(x.month))}</Text>
            <Text kind="title" color={brown.text}>{f.money(x.remaining, currency)}</Text>
            {Number(x.paid) > 0 && <Text kind="small" color={brown.text2}>{t.leftToPay(`${f.money(x.remaining, currency)} / ${f.money(x.amount, currency)}`)}</Text>}
          </View>
        );
      })}
      {!open.length && <Card style={{ gap: 4 }}><Text kind="heading">{t.allPaid}</Text><Text kind="sub">{t.allPaidBody}</Text></Card>}
      {!!open.length && <Note tone="grey" icon="clock" title={t.soonTitle}>{[t.soonBody, f.list(unit?.compound.office_address, hours)].filter(Boolean).join('\n')}</Note>}
      <Group title={t.paid}>
        {paid.map((x) => {
          const last = x.payments?.at(-1);
          return <Row key={x.id} title={t.feeOf(f.monthName(x.month))} sub={[f.money(x.amount, currency), last && t.paidOn(f.shortDate(last.paid_at)), last && t.receipt(ltr(`#${last.receipt_no}`))].filter(Boolean).join('\n')} after={<Tag tone="green">{t.paid}</Tag>} />;
        })}
      </Group>
      {!fees.length && <Text kind="sub" color={c.text2}>{unit?.number}</Text>}
    </>
  );
}
const styles = StyleSheet.create({ due: { backgroundColor: brown.bg, borderRadius: 24, borderCurve: 'continuous', padding: 18, gap: 4 } });
