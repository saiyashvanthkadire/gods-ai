import 'package:flutter/material.dart';

import '../theme/amma_tokens.dart';

enum ComponentState { ready, loading, empty, error, disabled }

class AmmaMessageCard extends StatelessWidget {
  const AmmaMessageCard({required this.message, this.tone = 'Gentle', this.onPlay, this.state = ComponentState.ready, super.key});
  final String message;
  final String tone;
  final VoidCallback? onPlay;
  final ComponentState state;

  @override
  Widget build(BuildContext context) => Card(
    color: Theme.of(context).colorScheme.primary,
    child: Padding(
      padding: const EdgeInsets.all(20),
      child: switch (state) {
        ComponentState.loading => const SkeletonLoader(height: 56),
        ComponentState.empty => const EmptyState(title: 'No Amma message yet', message: 'Your reminders will show up here.'),
        ComponentState.error => const ListTile(leading: Icon(Icons.error_outline), title: Text('Message unavailable')),
        _ => Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Chip(label: Text(tone)),
            const SizedBox(height: 8),
            Text(message, style: Theme.of(context).textTheme.bodyLarge?.copyWith(color: Theme.of(context).colorScheme.onPrimary)),
          ])),
          if (onPlay != null) IconButton(onPressed: state == ComponentState.disabled ? null : onPlay, tooltip: 'Play voice message', icon: const Icon(Icons.play_circle_outline)),
        ]),
      },
    ),
  );
}

class TimelineTile extends StatelessWidget {
  const TimelineTile({required this.time, required this.title, this.subtitle, this.icon = Icons.circle_outlined, this.isLast = false, super.key});
  final String time, title;
  final String? subtitle;
  final IconData icon;
  final bool isLast;

  @override
  Widget build(BuildContext context) => Semantics(
    container: true,
    label: '$time, $title${subtitle == null ? '' : ', $subtitle'}',
    child: IntrinsicHeight(child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      SizedBox(width: 52, child: Text(time, style: Theme.of(context).textTheme.labelMedium)),
      SizedBox(width: 32, child: Column(children: [Icon(icon, size: 20, semanticLabel: title), if (!isLast) Expanded(child: Container(width: 2, color: Theme.of(context).dividerColor))])),
      Expanded(child: Padding(padding: const EdgeInsets.only(left: 12, bottom: 20), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(title, style: Theme.of(context).textTheme.titleMedium), if (subtitle != null) Text(subtitle!, style: Theme.of(context).textTheme.bodyMedium)]))),
    ])),
  );
}

class StatCard extends StatelessWidget {
  const StatCard({required this.label, required this.value, this.icon = Icons.insights_outlined, this.state = ComponentState.ready, super.key});
  final String label, value;
  final IconData icon;
  final ComponentState state;
  @override
  Widget build(BuildContext context) => Card(child: Padding(padding: const EdgeInsets.all(16), child: switch (state) {
    ComponentState.loading => const SkeletonLoader(height: 56),
    ComponentState.empty => const Text('No data yet'),
    ComponentState.error => const Text('Could not load'),
    _ => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Icon(icon, semanticLabel: label), const SizedBox(height: 12), Text(value, style: Theme.of(context).textTheme.headlineSmall), Text(label, style: Theme.of(context).textTheme.bodyMedium)]),
  }));
}

class StreakBadge extends StatelessWidget {
  const StreakBadge({required this.days, this.label = 'day streak', super.key});
  final int days;
  final String label;
  @override
  Widget build(BuildContext context) => Semantics(label: '$days $label', child: Chip(avatar: const Icon(Icons.local_fire_department_outlined), label: Text('$days $label')));
}

class ClassCard extends StatelessWidget {
  const ClassCard({required this.subject, required this.time, this.room, this.state = ComponentState.ready, super.key});
  final String subject, time;
  final String? room;
  final ComponentState state;
  @override
  Widget build(BuildContext context) => Card(child: ListTile(
    leading: const Icon(Icons.school_outlined, semanticLabel: 'Class'),
    title: Text(state == ComponentState.error ? 'Class unavailable' : subject),
    subtitle: Text(state == ComponentState.loading ? 'Loading' : [time, if (room != null) room!].join(' · ')),
    enabled: state != ComponentState.disabled,
  ));
}

class AttendanceBar extends StatelessWidget {
  const AttendanceBar({required this.percent, this.label = 'Attendance', this.state = ComponentState.ready, super.key});
  final double percent;
  final String label;
  final ComponentState state;
  @override
  Widget build(BuildContext context) {
    final safePercent = percent.clamp(0, 100).toDouble();
    final color = safePercent >= 80 ? context.amma.success : context.amma.warning;
    return Semantics(label: '$label, ${safePercent.round()} percent', child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [Expanded(child: Text(label)), Text(state == ComponentState.loading ? 'Loading' : '${safePercent.round()}%')]),
      const SizedBox(height: 8),
      LinearProgressIndicator(value: state == ComponentState.loading ? null : safePercent / 100, color: color, backgroundColor: context.amma.trackBg, minHeight: 10, borderRadius: BorderRadius.circular(10)),
    ]));
  }
}

class ChipSelector<T> extends StatelessWidget {
  const ChipSelector({required this.options, required this.selected, required this.labelOf, required this.onChanged, this.multi = false, super.key});
  final List<T> options;
  final Set<T> selected;
  final String Function(T) labelOf;
  final ValueChanged<Set<T>> onChanged;
  final bool multi;
  @override
  Widget build(BuildContext context) => Wrap(spacing: 8, runSpacing: 8, children: options.map((option) => FilterChip(
    label: Text(labelOf(option)), selected: selected.contains(option),
    onSelected: (value) { final next = {...selected}; if (value && !multi) next.clear(); value ? next.add(option) : next.remove(option); onChanged(next); },
  )).toList());
}

class ToggleRow extends StatelessWidget {
  const ToggleRow({required this.title, required this.value, required this.onChanged, this.description, this.enabled = true, super.key});
  final String title;
  final bool value, enabled;
  final String? description;
  final ValueChanged<bool> onChanged;
  @override
  Widget build(BuildContext context) => SwitchListTile(title: Text(title), subtitle: description == null ? null : Text(description!), value: value, onChanged: enabled ? onChanged : null, contentPadding: EdgeInsets.zero);
}

class PermissionExplainer extends StatelessWidget {
  const PermissionExplainer({required this.title, required this.explanation, this.onContinue, super.key});
  final String title, explanation;
  final VoidCallback? onContinue;
  static Future<bool?> show(BuildContext context, {required String title, required String explanation}) => showDialog<bool>(context: context, builder: (_) => PermissionExplainer(title: title, explanation: explanation));
  @override
  Widget build(BuildContext context) => AlertDialog(
    icon: const Icon(Icons.favorite_outline, semanticLabel: 'Amma'),
    title: Text(title), content: Text(explanation),
    actions: [TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Not now')), FilledButton(onPressed: () { onContinue?.call(); Navigator.pop(context, true); }, child: const Text('Continue'))],
  );
}

class MoodPicker extends StatelessWidget {
  const MoodPicker({required this.selected, required this.onChanged, super.key});
  final String? selected;
  final ValueChanged<String> onChanged;
  static const moods = ['Great', 'Good', 'Okay', 'Low'];
  @override
  Widget build(BuildContext context) => Wrap(spacing: 8, runSpacing: 8, children: moods.map((mood) => ChoiceChip(label: Text(mood), selected: selected == mood, onSelected: (_) => onChanged(mood))).toList());
}

class MiniBarChart extends StatelessWidget {
  const MiniBarChart({required this.values, required this.labels, this.state = ComponentState.ready, super.key});
  final List<double> values;
  final List<String> labels;
  final ComponentState state;
  @override
  Widget build(BuildContext context) {
    if (state == ComponentState.loading) return const SkeletonLoader(height: 120);
    if (values.isEmpty || state == ComponentState.empty) return const EmptyState(title: 'No chart data', message: 'Your weekly activity will appear here.');
    final max = values.fold<double>(1, (a, b) => a > b ? a : b);
    return SizedBox(height: 140, child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: List.generate(values.length, (i) => Expanded(child: Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: Column(mainAxisAlignment: MainAxisAlignment.end, children: [
      Expanded(child: Align(alignment: Alignment.bottomCenter, child: Semantics(label: '${labels[i]}, ${values[i]}', child: FractionallySizedBox(heightFactor: (values[i] / max).clamp(.04, 1), child: DecoratedBox(decoration: BoxDecoration(color: Theme.of(context).colorScheme.primary, borderRadius: BorderRadius.circular(8)), child: const SizedBox(width: 22))))),
      const SizedBox(height: 8), Text(labels[i], maxLines: 1, overflow: TextOverflow.ellipsis, style: Theme.of(context).textTheme.labelSmall),
    ]))))));
  }
}

class DeadlineTile extends StatelessWidget {
  const DeadlineTile({required this.title, required this.dueLabel, this.daysLeft, super.key});
  final String title, dueLabel;
  final int? daysLeft;
  @override
  Widget build(BuildContext context) => ListTile(leading: const Icon(Icons.event_outlined), title: Text(title), subtitle: Text(dueLabel), trailing: daysLeft == null ? null : Chip(label: Text(daysLeft == 0 ? 'Today' : '${daysLeft}d left')));
}

class EscalationBanner extends StatelessWidget {
  const EscalationBanner({required this.title, required this.message, this.state = ComponentState.ready, super.key});
  final String title, message;
  final ComponentState state;
  @override
  Widget build(BuildContext context) => Semantics(liveRegion: true, child: Card(color: Theme.of(context).colorScheme.errorContainer, child: ListTile(leading: const Icon(Icons.notifications_active_outlined), title: Text(title), subtitle: Text(message), enabled: state != ComponentState.disabled)));
}

class EmptyState extends StatelessWidget {
  const EmptyState({required this.title, required this.message, this.icon = Icons.spa_outlined, super.key});
  final String title, message;
  final IconData icon;
  @override
  Widget build(BuildContext context) => Center(child: Padding(padding: const EdgeInsets.all(24), child: Column(mainAxisSize: MainAxisSize.min, children: [Icon(icon, size: 36, semanticLabel: title), const SizedBox(height: 12), Text(title, style: Theme.of(context).textTheme.titleLarge, textAlign: TextAlign.center), const SizedBox(height: 4), Text(message, textAlign: TextAlign.center)])));
}

class SkeletonLoader extends StatelessWidget {
  const SkeletonLoader({this.height = 20, this.width = double.infinity, super.key});
  final double height, width;
  @override
  Widget build(BuildContext context) => ExcludeSemantics(child: SizedBox(width: width, height: height, child: DecoratedBox(decoration: BoxDecoration(color: context.amma.trackBg, borderRadius: BorderRadius.circular(12)))));
}
