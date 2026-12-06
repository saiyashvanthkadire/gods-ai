import 'package:flutter/material.dart';

import '../theme/amma_tokens.dart';

class ResponsiveScaffold extends StatelessWidget {
  const ResponsiveScaffold({
    required this.child,
    required this.selectedIndex,
    required this.onDestinationSelected,
    this.ammasPanel,
    this.destinations = const [
      NavigationItem('Home', Icons.home_outlined),
      NavigationItem('Timetable', Icons.calendar_month_outlined),
      NavigationItem('Attendance', Icons.fact_check_outlined),
      NavigationItem('Care and Study', Icons.favorite_outline),
      NavigationItem('Settings', Icons.settings_outlined),
    ],
    super.key,
  });

  final Widget child;
  final int selectedIndex;
  final ValueChanged<int> onDestinationSelected;
  final Widget? ammasPanel;
  final List<NavigationItem> destinations;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) {
      final width = constraints.maxWidth;
      final compact = width < 600;
      final medium = width >= 600 && width < 1024;
      final expanded = width >= 1024 && width < 1440;
      final large = width >= 1440;
      final tokens = context.amma;
      final content = SafeArea(child: child);

      if (compact) {
        return Scaffold(
          body: content,
          bottomNavigationBar: NavigationBar(
            selectedIndex: selectedIndex,
            onDestinationSelected: onDestinationSelected,
            destinations: destinations.map((item) => NavigationDestination(
              icon: Icon(item.icon), selectedIcon: Icon(item.icon), label: item.label,
            )).toList(),
          ),
        );
      }

      if (medium) {
        return Scaffold(
          body: Row(children: [
            NavigationRail(
              selectedIndex: selectedIndex,
              onDestinationSelected: onDestinationSelected,
              labelType: NavigationRailLabelType.all,
              destinations: destinations.map((item) => NavigationRailDestination(
                icon: Icon(item.icon), selectedIcon: Icon(item.icon), label: Text(item.label),
              )).toList(),
            ),
            const VerticalDivider(width: 1),
            Expanded(child: content),
          ]),
        );
      }

      final navWidth = large ? 260.0 : 88.0;
      return Scaffold(
        backgroundColor: tokens.canvas,
        body: Row(children: [
          if (large)
            SizedBox(
              width: navWidth,
              child: NavigationDrawer(
                selectedIndex: selectedIndex,
                onDestinationSelected: onDestinationSelected,
                children: [
                  const Padding(
                    padding: EdgeInsets.fromLTRB(24, 24, 16, 16),
                    child: Text('Amma AI', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
                  ),
                  ...destinations.map((item) => NavigationDrawerDestination(
                    icon: Icon(item.icon), label: Text(item.label),
                  )),
                ],
              ),
            )
          else
            NavigationRail(
              selectedIndex: selectedIndex,
              onDestinationSelected: onDestinationSelected,
              labelType: NavigationRailLabelType.all,
              destinations: destinations.map((item) => NavigationRailDestination(
                icon: Icon(item.icon), selectedIcon: Icon(item.icon), label: Text(item.label),
              )).toList(),
            ),
          Expanded(
            child: Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 1200),
                child: Padding(
                  padding: EdgeInsets.all(large ? 32 : 24),
                  child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    Expanded(child: Column(children: [
                      const _PhoneCapabilitiesBanner(),
                      Expanded(child: content),
                    ])),
                    if (expanded && ammasPanel != null) ...[
                      const SizedBox(width: 24),
                      SizedBox(width: 280, child: ammasPanel),
                    ],
                    if (large && ammasPanel != null) ...[
                      const SizedBox(width: 24),
                      SizedBox(width: 300, child: ammasPanel),
                    ],
                  ]),
                ),
              ),
            ),
          ),
        ]),
      );
    },
  );
}

class _PhoneCapabilitiesBanner extends StatelessWidget {
  const _PhoneCapabilitiesBanner();

  @override
  Widget build(BuildContext context) => Container(
    width: double.infinity,
    margin: const EdgeInsets.only(bottom: 16),
    child: const Card(
      child: ListTile(
        dense: true,
        leading: Icon(Icons.phone_android_outlined),
        title: Text('Reminders and location checks run on your phone.'),
      ),
    ),
  );
}

@immutable
class NavigationItem {
  const NavigationItem(this.label, this.icon);
  final String label;
  final IconData icon;
}
