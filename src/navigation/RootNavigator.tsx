import type { SignupConsent } from '../api/auth';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps, NavigatorScreenParams } from '@react-navigation/native';

import SplashScreen from '../screens/Auth/SplashScreen';
import OnboardingScreen from '../screens/Auth/OnboardingScreen';
import TermsAgreementScreen from '../screens/Auth/TermsAgreementScreen';
import ProfileSetupScreen from '../screens/Auth/ProfileSetupScreen';
import HomeScreen from '../screens/Home/HomeScreen';
import SearchScreen from '../screens/Home/SearchScreen';

import ClothDetailScreen from '../screens/Clothing/ClothDetailScreen';
import CameraPreviewScreen from '../screens/Clothing/CameraPreviewScreen';
import ClothRegisterScreen from '../screens/Clothing/ClothRegisterScreen';
import ClothRegisterCompleteScreen from '../screens/Clothing/ClothRegisterCompleteScreen';

import RentalRequestScreen from '../screens/Rental/RentalRequestScreen';
import RentalConfirmScreen from '../screens/Rental/RentalConfirmScreen';
import RentalCompleteScreen from '../screens/Rental/RentalCompleteScreen';
import ReceivedRequestsScreen from '../screens/Rental/ReceivedRequestsScreen';
import ReceivedRequestDetailScreen from '../screens/Rental/ReceivedRequestDetailScreen';
import TradeDetailScreen from '../screens/Rental/TradeDetailScreen';
import MyTradesScreen from '../screens/Rental/MyTradesScreen';
import MyPageScreen from '../screens/My/MyPageScreen';
import MyClothesScreen from '../screens/My/MyClothesScreen';
import UserProfileScreen from '../screens/My/UserProfileScreen';
import NotificationsScreen from '../screens/My/NotificationsScreen';
import WithdrawScreen from '../screens/My/WithdrawScreen';
import TradePhotoScreen from '../screens/Rental/TradePhotoScreen';
import TradePhotoCompareScreen from '../screens/Rental/TradePhotoCompareScreen';
import TradeCompleteScreen from '../screens/Rental/TradeCompleteScreen';
import TradeReportScreen from '../screens/Rental/TradeReportScreen';

import TabBar, { type TabKey } from '../components/common/TabBar';

import { API_DEMO_MODE } from '../constants/demoMode';
import { DEMO_START_SCREEN } from '../mocks/demoScenario';
import type { CheckpointStage, TradeMethod } from '../types/rental';

export type MainTabParamList = {
  Home: undefined;
  MyTrades: { tab?: '빌린 옷' | '빌려준 옷' } | undefined;
  MyPage: undefined;
};

export type RootStackParamList = {
  Splash: undefined;
  Onboarding: undefined;
  TermsAgreement: undefined;
  ProfileSetup: { edit: true; consent?: never } | { edit?: false; consent: SignupConsent }; // edit: 마이 > 프로필 수정
  Search: undefined;
  UserProfile: { userId: string };
  Notifications: undefined;
  Withdraw: undefined;
  Main: NavigatorScreenParams<MainTabParamList> | undefined;

  ClothDetail: { clothId: string };
  CameraPreview: undefined;
  ClothRegister: { clothId: string } | undefined;
  ClothRegisterComplete: { clothId: string };

  RentalRequest: { clothId: string };
  RentalConfirm: {
    clothId: string;
    start: number;
    end: number;
    method: TradeMethod;
  };
  RentalComplete: { rentalId: number } | undefined;
  ReceivedRequests: { clothId?: string } | undefined;
  ReceivedRequestDetail: { rentalId: string };
  TradeDetail: { rentalId: string; photosReviewed?: boolean };
  MyClothes: undefined;
  // stage가 있으면 서버 거래 사진입니다 (ownerWashes는 반납 안내 문구용)
  TradePhoto: { rentalId: string; stage?: CheckpointStage; ownerWashes?: boolean };
  TradePhotoCompare: { rentalId: string; ownerReview?: boolean };
  TradeComplete: { rentalId: string };
  TradeReport: { rentalId: string };
};

// 탭 화면에서 스택 화면(상세 등)으로도 이동할 수 있도록 두 내비게이터 타입을 합칩니다
export type MainTabScreenProps<T extends keyof MainTabParamList> = CompositeScreenProps<
  BottomTabScreenProps<MainTabParamList, T>,
  NativeStackScreenProps<RootStackParamList>
>;

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();

const TAB_ROUTES: Record<TabKey, keyof MainTabParamList> = {
  home: 'Home',
  trade: 'MyTrades',
  my: 'MyPage',
};
const ROUTE_TABS: Record<keyof MainTabParamList, TabKey> = {
  Home: 'home',
  MyTrades: 'trade',
  MyPage: 'my',
};

function MainTabs() {
  return (
    <Tab.Navigator
      screenOptions={{ headerShown: false }}
      tabBar={({ state, navigation }) => (
        <TabBar
          active={ROUTE_TABS[state.routeNames[state.index] as keyof MainTabParamList]}
          onPressTab={(key) => navigation.navigate(TAB_ROUTES[key])}
        />
      )}
    >
      <Tab.Screen name="Home" component={HomeScreen} />
      <Tab.Screen name="MyTrades" component={MyTradesScreen} />
      <Tab.Screen name="MyPage" component={MyPageScreen} />
    </Tab.Navigator>
  );
}

export default function RootNavigator() {
  return (
    <Stack.Navigator
      initialRouteName={
        API_DEMO_MODE
          ? 'Main'
          : __DEV__ && DEMO_START_SCREEN === 'camera'
            ? 'CameraPreview'
            : 'Splash'
      }
    >
      {__DEV__ && (
        <Stack.Screen
          name="CameraPreview"
          component={CameraPreviewScreen}
          options={{ headerShown: false }}
        />
      )}

      <Stack.Screen name="MyClothes" component={MyClothesScreen} options={{ headerShown: false }} />
      <Stack.Screen
        name="TradePhoto"
        component={TradePhotoScreen}
        options={{ headerShown: false, gestureEnabled: false }}
      />
      <Stack.Screen
        name="TradePhotoCompare"
        component={TradePhotoCompareScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="TradeComplete"
        component={TradeCompleteScreen}
        options={{ headerShown: false, gestureEnabled: false }}
      />
      <Stack.Screen
        name="TradeReport"
        component={TradeReportScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="ClothRegister"
        component={ClothRegisterScreen}
        options={{ headerShown: false, gestureEnabled: false }}
      />
      <Stack.Screen
        name="ClothRegisterComplete"
        component={ClothRegisterCompleteScreen}
        options={{ headerShown: false, gestureEnabled: false }}
      />

      <Stack.Screen name="Splash" component={SplashScreen} options={{ headerShown: false }} />
      <Stack.Screen
        name="Onboarding"
        component={OnboardingScreen}
        options={{ headerShown: false, gestureEnabled: false }}
      />
      <Stack.Screen
        name="TermsAgreement"
        component={TermsAgreementScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="ProfileSetup"
        component={ProfileSetupScreen}
        options={{ headerShown: false }}
      />

      <Stack.Screen name="Main" component={MainTabs} options={{ headerShown: false }} />

      <Stack.Screen name="Search" component={SearchScreen} options={{ headerShown: false }} />
      <Stack.Screen
        name="UserProfile"
        component={UserProfileScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="Notifications"
        component={NotificationsScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen name="Withdraw" component={WithdrawScreen} options={{ headerShown: false }} />

      <Stack.Screen
        name="ClothDetail"
        component={ClothDetailScreen}
        options={{ headerShown: false }}
      />

      <Stack.Screen
        name="RentalRequest"
        component={RentalRequestScreen}
        options={{ headerShown: false }}
      />

      <Stack.Screen
        name="RentalConfirm"
        component={RentalConfirmScreen}
        options={{ headerShown: false }}
      />

      <Stack.Screen
        name="RentalComplete"
        component={RentalCompleteScreen}
        options={{ headerShown: false, gestureEnabled: false }}
      />

      <Stack.Screen
        name="ReceivedRequests"
        component={ReceivedRequestsScreen}
        options={{ headerShown: false }}
      />

      <Stack.Screen
        name="ReceivedRequestDetail"
        component={ReceivedRequestDetailScreen}
        options={{ headerShown: false }}
      />

      <Stack.Screen
        name="TradeDetail"
        component={TradeDetailScreen}
        options={{ headerShown: false }}
      />
    </Stack.Navigator>
  );
}
