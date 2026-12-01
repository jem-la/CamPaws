import { TabList, Tabs, TabSlot, TabTrigger } from 'expo-router/ui';
import { Pressable, StyleSheet, Text, View, type PressableProps } from 'react-native';

const items = [
  { name: 'home', href: '/', label: 'Home' },
  { name: 'map', href: '/map', label: 'Map' },
  { name: 'walk', href: '/walk', label: 'Walk' },
  { name: 'search', href: '/explore', label: 'Search' },
  { name: 'profile', href: '/profile', label: 'Profile' },
] as const;

type TabName = (typeof items)[number]['name'];

const iconPaths: Record<TabName, string> = {
  home: 'M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z',
  map: 'M20 10c0 5-8 11-8 11s-8-6-8-11a8 8 0 1 1 16 0z M15 10a3 3 0 1 0-6 0 3 3 0 0 0 6 0z',
  walk: 'M12 13c-2.4 0-3.4 2-5.2 3.6C4.5 18.7 6.4 22 9 21c2.4-.9 3.6-.9 6 0 2.6 1 4.5-2.3 2.2-4.4C15.4 15 14.4 13 12 13z M6 11a2 2.5 0 1 0-4 0 2 2.5 0 1 0 4 0z M11 6a2 2.5 0 1 0-4 0 2 2.5 0 1 0 4 0z M17 6a2 2.5 0 1 0-4 0 2 2.5 0 1 0 4 0z M22 11a2 2.5 0 1 0-4 0 2 2.5 0 1 0 4 0z',
  search: 'M17 10a7 7 0 1 0-14 0 7 7 0 0 0 14 0z M15 15l6 6',
  profile: 'M16 7a4 4 0 1 0-8 0 4 4 0 0 0 8 0z M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2',
};

// Web tab bar built with expo-router's headless tabs, since the native tab bar isn't available in browsers.
export default function AppTabs() {
  return (
    <Tabs>
      <TabSlot style={styles.page} />

      <TabList asChild>
        <View style={styles.tabBar}>
          {items.map((item) => (
            <TabTrigger
              key={item.name}
              name={item.name}
              href={item.href}
              resetOnFocus
              asChild
            >
              <TabButton icon={item.name} label={item.label} />
            </TabTrigger>
          ))}
        </View>
      </TabList>
    </Tabs>
  );
}

type TabButtonProps = PressableProps & {
  icon: TabName;
  label: string;
  isFocused?: boolean;
};

function TabButton({ icon, label, isFocused, ...props }: TabButtonProps) {
  const color = isFocused ? '#cc3045' : '#777777';

  return (
    <Pressable {...props} style={styles.tab}>
      <svg
        width={22}
        height={22}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d={iconPaths[icon]} />
      </svg>

      <Text style={[styles.label, { color }, isFocused && styles.active]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    paddingBottom: 80,
  },
  tabBar: {
    position: 'absolute',
    bottom: 0,
    alignSelf: 'center',
    width: '100%',
    maxWidth: 430,
    height: 72,
    backgroundColor: '#ffffff',
    borderTopWidth: 1,
    borderTopColor: '#eeeeee',
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  tab: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  label: {
    fontSize: 10,
  },
  active: {
    fontWeight: '700',
  },
});