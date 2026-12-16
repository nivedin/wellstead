import { router } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { BodyFigure } from '@/components/body/body-figure';
import { Icon } from '@/components/icon';
import { DayLead, ListGroup, ListRow } from '@/components/list-row';
import { PressScale } from '@/components/press-scale';
import { SectionHeading } from '@/components/section-heading';
import { RAIL_TEXT_SCALE, Rail, RailAction, railStyles, useRailCardWidth } from '@/components/template-rail';
import { tileFigure } from '@/components/today-hero';
import { radius, spacing, useColors } from '@/constants/theme';
import type { TemplateSummary } from '@/db/templates';
import type { Muscle } from '@/db/types';
import { muscleLabel, withoutEquipment } from '@/lib/labels';
import { exerciseMuscles } from '@/lib/muscle-progress';
import type { TodayMore } from '@/lib/use-today';

const TILE = 44;

const openExercise = (id: string) => router.push({ pathname: '/exercise/[id]', params: { id } });

type Props = {
  more: TodayMore;
  /** Opens a template's sheet, to start it from there. */
  onTemplate: (template: TemplateSummary) => void;
  onEmpty: () => void;
};

/** What Today shows under the card, in the order its state gives. */
export function TodaySections({ more, onTemplate, onEmpty }: Props) {
  return (
    <View style={styles.sections}>
      {more.sections.map((section) => {
        switch (section) {
          case 'plan':
            return <Plan key={section} plan={more.plan!} />;
          case 'since':
            return <Since key={section} since={more.since!} />;
          case 'next':
            return <Next key={section} next={more.next!} onTemplate={onTemplate} />;
          case 'recovery':
            return <Recovery key={section} recovery={more.recovery!} />;
          case 'bests':
            return <Bests key={section} bests={more.bests!} />;
          case 'others':
            return <Others key={section} others={more.others!} onTemplate={onTemplate} onEmpty={onEmpty} />;
        }
      })}
    </View>
  );
}

function Plan({ plan }: { plan: NonNullable<TodayMore['plan']> }) {
  const c = useColors();
  return (
    <View style={styles.section}>
      <SectionHeading title="Today's Plan" detail={plan.sets} />
      <ListGroup>
        {plan.rows.map((row, i) => {
          const name = withoutEquipment(row.name);
          return (
            <ListRow
              key={row.key}
              first={i === 0}
              chevron={false}
              lead={<ExerciseTile name={row.name} muscle={row.muscle} />}
              label={[name, row.target, row.last && `last time ${row.last}`].filter(Boolean).join(', ')}
              onPress={() => openExercise(row.id)}>
              <View style={styles.text}>
                <View style={styles.line}>
                  <Text style={[styles.name, styles.shrink, { color: c.text }]} numberOfLines={1}>
                    {name}
                  </Text>
                  {row.target && <Text style={[styles.figure, { color: c.text }]}>{row.target}</Text>}
                </View>
                {row.last && (
                  <Text style={[styles.detail, { color: c.textSecondary }]} numberOfLines={1}>
                    Last: {row.last}
                  </Text>
                )}
              </View>
            </ListRow>
          );
        })}
        {plan.equipment && (
          <View style={[styles.footer, { borderTopColor: c.separator }]}>
            <Icon ios="dumbbell.fill" android="fitness_center" size={16} color={c.textSecondary} />
            <Text style={[styles.detail, styles.shrink, { color: c.textSecondary }]}>{plan.equipment}</Text>
          </View>
        )}
      </ListGroup>
    </View>
  );
}

/** An exercise's still: half the body, in the accent where it works. */
function ExerciseTile({ name, muscle }: { name: string; muscle: Muscle }) {
  const c = useColors();
  const worked = useMemo(() => exerciseMuscles(name, muscle), [name, muscle]);
  const { height, top } = tileFigure(muscle, TILE);
  return (
    <View style={[styles.tile, { backgroundColor: c.inset }]}>
      <BodyFigure worked={worked} width={TILE} height={height} style={{ position: 'absolute', top }} />
    </View>
  );
}

function Since({ since }: { since: NonNullable<TodayMore['since']> }) {
  const c = useColors();
  return (
    <View style={styles.section}>
      <SectionHeading title="Since Last Time" detail={since.day} />
      <ListGroup>
        {since.rows.map((row, i) => (
          <ListRow
            key={row.exercise_id}
            first={i === 0}
            chevron={false}
            compact
            label={`${row.name}, ${row.set}, ${row.gain}`}
            onPress={() => openExercise(row.exercise_id)}>
            <View style={[styles.text, styles.line]}>
              <Text style={[styles.body, styles.shrink, { color: c.text }]} numberOfLines={1}>
                {row.name}
              </Text>
              <View style={styles.figures}>
                <Text style={[styles.detail, { color: c.text }]}>{row.set}</Text>
                <Text style={[styles.gain, { color: c.onTint }]}>{row.gain}</Text>
              </View>
            </View>
          </ListRow>
        ))}
      </ListGroup>
    </View>
  );
}

function Next({
  next,
  onTemplate,
}: {
  next: NonNullable<TodayMore['next']>;
  onTemplate: (template: TemplateSummary) => void;
}) {
  const c = useColors();
  return (
    <View style={styles.section}>
      <SectionHeading title="Next Up" />
      <ListGroup>
        {next.map(({ day, template, muscles }, i) => (
          <ListRow
            key={day}
            first={i === 0}
            lead={<DayLead at={day} />}
            label={[
              new Date(day).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }),
              template.name,
              muscles,
            ]
              .filter(Boolean)
              .join(', ')}
            onPress={() => onTemplate(template)}>
            <View style={styles.text}>
              <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>
                {template.name}
              </Text>
              {muscles !== '' && (
                <Text style={[styles.detail, { color: c.textSecondary }]} numberOfLines={1}>
                  {muscles}
                </Text>
              )}
            </View>
          </ListRow>
        ))}
      </ListGroup>
    </View>
  );
}

function Recovery({ recovery }: { recovery: NonNullable<TodayMore['recovery']> }) {
  const c = useColors();
  return (
    <View style={styles.section}>
      <SectionHeading title="Recovery" onPress={() => router.navigate('/profile')} />
      <View style={[styles.card, { backgroundColor: c.surface }]}>
        {recovery.recovering.length > 0 && (
          <View style={styles.group}>
            <Text style={[styles.groupLabel, { color: c.textSecondary }]}>Recovering</Text>
            <View style={styles.chips}>
              {recovery.recovering.map(({ muscle, ready }) => (
                <View
                  key={muscle}
                  accessible
                  accessibilityLabel={`${muscleLabel[muscle]}, ready ${ready.spoken}`}
                  style={[styles.chip, { backgroundColor: c.inset }]}>
                  <Text style={[styles.plain, { color: c.text }]}>{muscleLabel[muscle]}</Text>
                  <Text style={[styles.plain, styles.tabular, { color: c.textSecondary }]}>{ready.text}</Text>
                </View>
              ))}
            </View>
          </View>
        )}
        {recovery.ready.length > 0 && (
          <View style={styles.group}>
            <Text style={[styles.groupLabel, { color: c.textSecondary }]}>Ready</Text>
            <View style={styles.chips}>
              {recovery.ready.map((muscle) => (
                <View key={muscle} style={[styles.chip, styles.outlined, { borderColor: c.separator }]}>
                  <Text style={[styles.plain, { color: c.text }]}>{muscleLabel[muscle]}</Text>
                </View>
              ))}
            </View>
          </View>
        )}
      </View>
    </View>
  );
}

function Bests({ bests }: { bests: NonNullable<TodayMore['bests']> }) {
  const c = useColors();
  return (
    <View style={styles.section}>
      <SectionHeading title="New Bests" detail="This Week" />
      <ListGroup>
        {bests.map((best, i) => (
          <ListRow
            key={best.exercise_id}
            first={i === 0}
            chevron={false}
            lead={
              <View style={[styles.trophy, { backgroundColor: c.accentTint }]}>
                <Icon ios="trophy.fill" android="emoji_events" size={18} color={c.onTint} />
              </View>
            }
            label={`${best.name}, ${best.day}, ${best.set}`}
            onPress={() => openExercise(best.exercise_id)}>
            <View style={styles.text}>
              <View style={styles.line}>
                <Text style={[styles.name, styles.shrink, { color: c.text }]} numberOfLines={1}>
                  {best.name}
                </Text>
                <Text style={[styles.figure, { color: c.text }]}>{best.set}</Text>
              </View>
              <Text style={[styles.detail, { color: c.textSecondary }]} numberOfLines={1}>
                {best.day}
              </Text>
            </View>
          </ListRow>
        ))}
      </ListGroup>
    </View>
  );
}

function Others({
  others,
  onTemplate,
  onEmpty,
}: {
  others: NonNullable<TodayMore['others']>;
  onTemplate: (template: TemplateSummary) => void;
  onEmpty: () => void;
}) {
  const c = useColors();
  const width = useRailCardWidth();
  return (
    <View style={styles.section}>
      <SectionHeading title="Other Workouts" />
      <Rail>
        {others.map(({ template, muscles, last }) => (
          <PressScale
            key={template.id}
            accessibilityLabel={[template.name, muscles, last].filter(Boolean).join(', ')}
            onPress={() => onTemplate(template)}
            style={[railStyles.card, { width, backgroundColor: c.surface }]}>
            <Text style={[railStyles.name, { color: c.text }]} numberOfLines={2} maxFontSizeMultiplier={RAIL_TEXT_SCALE}>
              {template.name}
            </Text>
            {muscles !== '' && (
              <Text
                style={[railStyles.line, { color: c.textSecondary }]}
                numberOfLines={2}
                maxFontSizeMultiplier={RAIL_TEXT_SCALE}>
                {muscles}
              </Text>
            )}
            {last && (
              <Text style={[styles.last, { color: c.textSecondary }]} numberOfLines={1} maxFontSizeMultiplier={RAIL_TEXT_SCALE}>
                {last}
              </Text>
            )}
          </PressScale>
        ))}
        <RailAction title="Empty Workout" onPress={onEmpty} />
      </Rail>
    </View>
  );
}

const styles = StyleSheet.create({
  sections: { gap: spacing.lg },
  section: { gap: 10 },
  text: { flex: 1, minWidth: 0 },
  // A name and its figure: side by side, or the figure on a line of its own when both don't fit.
  line: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    columnGap: spacing.sm,
  },
  shrink: { flexShrink: 1 },
  figures: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  // iOS Headline, Body and Subheadline.
  name: { fontSize: 17, fontWeight: '600' },
  body: { fontSize: 17 },
  plain: { fontSize: 15 },
  detail: { fontSize: 15, fontVariant: ['tabular-nums'] },
  figure: { fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  gain: { minWidth: 64, textAlign: 'right', fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  tabular: { fontVariant: ['tabular-nums'] },
  tile: {
    alignSelf: 'center',
    width: TILE,
    height: TILE,
    marginRight: 12,
    borderRadius: 10,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  card: { borderRadius: radius.group, borderCurve: 'continuous', padding: 14, paddingBottom: spacing.md, gap: 14 },
  group: { gap: spacing.sm },
  groupLabel: { fontSize: 13, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 30,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
  },
  outlined: { borderWidth: 1 },
  trophy: {
    alignSelf: 'center',
    width: 40,
    height: 40,
    marginRight: 12,
    borderRadius: 12,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  last: { marginTop: 'auto', fontSize: 13, fontVariant: ['tabular-nums'] },
});
