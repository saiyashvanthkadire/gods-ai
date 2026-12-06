import 'package:flutter/material.dart';

import 'core/theme/amma_theme.dart';
import 'core/ui/responsive_scaffold.dart';
import 'core/ui/ui_gallery.dart';

void main() => runApp(const AmmaApp());

class AmmaApp extends StatelessWidget {
  const AmmaApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'GodsI AI',
      debugShowCheckedModeBanner: false,
      theme: AmmaTheme.light(),
      darkTheme: AmmaTheme.dark(),
      themeMode: ThemeMode.system,
      home: ResponsiveScaffold(
        selectedIndex: 0,
        onDestinationSelected: (_) {},
        child: const UiGallery(),
      ),
    );
  }
}
