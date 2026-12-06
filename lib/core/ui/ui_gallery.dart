import 'package:flutter/material.dart';

import 'amma_components.dart';

class UiGallery extends StatelessWidget {
  const UiGallery({super.key});

  @override
  Widget build(BuildContext context) => LayoutBuilder(builder: (context, constraints) {
    final columns = constraints.maxWidth < 600 ? 1 : constraints.maxWidth < 1024 ? 2 : 3;
    return SingleChildScrollView(child: Padding(
      padding: EdgeInsets.all(constraints.maxWidth < 600 ? 16 : 24),
      child: Center(child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 1100), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('GodsI AI · UI gallery', style: Theme.of(context).textTheme.headlineSmall),
        const SizedBox(height: 8),
        Text('Phase 1 component preview', style: Theme.of(context).textTheme.bodyMedium),
        const SizedBox(height: 20),
        const SizedBox(height: 20),
        GridView.count(
          crossAxisCount: columns,
          crossAxisSpacing: 16,
          mainAxisSpacing: 16,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          childAspectRatio: columns == 1 ? 2.4 : 1.7,
          children: const [
            AmmaMessageCard(message: 'Class starts at 9:00. Have breakfast, kanna, then leave by 8:20.', tone: 'Gentle', onPlay: _noop),
            StatCard(label: 'Classes this week', value: '18'),
            StatCard(label: 'On-time arrivals', value: '4 days', icon: Icons.schedule_outlined),
            _AttendancePreview(),
            _SelectorPreview(),
            _MoodPreview(),
            _ChartPreview(),
            _DeadlinePreview(),
            _PermissionPreview(),
            _EmptyPreview(),
          ],
        ),
        const SizedBox(height: 24),
        Text('Today’s timeline', style: Theme.of(context).textTheme.titleLarge),
        const SizedBox(height: 16),
        const TimelineTile(time: '7:00', title: 'Wake up', subtitle: 'Alarm set', icon: Icons.alarm_outlined),
        const TimelineTile(time: '8:20', title: 'Leave home', subtitle: 'College day', icon: Icons.directions_walk_outlined),
        const TimelineTile(time: '8:50', title: 'Reach college', subtitle: 'Location check on device', icon: Icons.place_outlined, isLast: true),
      ]))),
    ));
  });
}

void _noop() {}

class _AttendancePreview extends StatelessWidget {
  const _AttendancePreview();
  @override
  Widget build(BuildContext context) => const Card(child: Padding(padding: EdgeInsets.all(16), child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [AttendanceBar(label: 'Mathematics', percent: 86), SizedBox(height: 16), AttendanceBar(label: 'Physics', percent: 72)])));
}

class _SelectorPreview extends StatefulWidget {
  const _SelectorPreview();
  @override
  State<_SelectorPreview> createState() => _SelectorPreviewState();
}
class _SelectorPreviewState extends State<_SelectorPreview> {
  Set<String> value = const {'Soft Amma'};
  @override
  Widget build(BuildContext context) => Card(child: Padding(padding: const EdgeInsets.all(16), child: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.start, children: [Text('Amma style', style: Theme.of(context).textTheme.titleMedium), const SizedBox(height: 12), ChipSelector<String>(options: const ['Soft Amma', 'Strict Amma', 'Funny Amma'], selected: value, labelOf: (s) => s, onChanged: (next) => setState(() => value = next))])));
}

class _MoodPreview extends StatefulWidget {
  const _MoodPreview();
  @override
  State<_MoodPreview> createState() => _MoodPreviewState();
}
class _MoodPreviewState extends State<_MoodPreview> {
  String? selected = 'Good';
  @override
  Widget build(BuildContext context) => Card(child: Padding(padding: const EdgeInsets.all(16), child: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.start, children: [Text('How are you today?', style: Theme.of(context).textTheme.titleMedium), const SizedBox(height: 12), MoodPicker(selected: selected, onChanged: (v) => setState(() => selected = v))])));
}

class _ChartPreview extends StatelessWidget {
  const _ChartPreview();
  @override
  Widget build(BuildContext context) => const Card(child: Padding(padding: EdgeInsets.all(16), child: MiniBarChart(values: [2, 4, 3, 5, 4, 6, 3], labels: ['M', 'T', 'W', 'T', 'F', 'S', 'S'])));
}

class _DeadlinePreview extends StatelessWidget {
  const _DeadlinePreview();
  @override
  Widget build(BuildContext context) => const Card(child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [DeadlineTile(title: 'Physics assignment', dueLabel: 'Due Friday', daysLeft: 2), Divider(height: 1), DeadlineTile(title: 'History reading', dueLabel: 'Due tomorrow', daysLeft: 1)]));
}

class _PermissionPreview extends StatefulWidget {
  const _PermissionPreview();
  @override
  State<_PermissionPreview> createState() => _PermissionPreviewState();
}
class _PermissionPreviewState extends State<_PermissionPreview> {
  bool enabled = false;
  @override
  Widget build(BuildContext context) => Card(child: Padding(padding: const EdgeInsets.all(16), child: Center(child: ToggleRow(title: 'Voice reminders', description: 'Play spoken Amma messages', value: enabled, onChanged: (v) => setState(() => enabled = v)))));
}

class _EmptyPreview extends StatelessWidget {
  const _EmptyPreview();
  @override
  Widget build(BuildContext context) => const Card(child: EmptyState(title: 'All caught up', message: 'You can take a little breather.'));
}
