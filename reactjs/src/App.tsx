import React, { MouseEvent, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { Provider } from 'react-redux';
import PrivateRouteHandler from './privateRoute';
import store from './store';
import './css/main.css';
import './css/reset.css';
import './js/index';

import Header from './components/header';
import Landing from './components/landing';
import Signup from './components/forms/signup';
import Signin from './components/forms/signin';
import Home from './components/home';
import Dashboard from './components/dashboard';
import ModalMessage from './components/forms/messaging';
import ReplyMessage from './components/forms/reply';
import ViewMessages from './components/viewMessages';
import SentMessages from './components/sentMessages';
import ComicBookList from './components/dashboard/comicbooklist';
import ComicBookListIssues from './components/dashboard/comicbooklistissues';
import CreatePublisher from './components/forms/createpublisher';
import ComicBookListTitle from './components/forms/comicbooklisttitle';
import ComicBook from './components/forms/comicbook';
import Sale from './components/sale';
import SaleForm from './components/forms/saleform';
import WishList from './components/wishlist';
import WishListForm from './components/forms/wishlistform';
import EmailPasswordReset from './components/forms/emailpasswordreset';
import PasswordReset from './components/forms/passwordreset';
import Profile from './components/profile';
import ProfileForm from './components/forms/profileform';
import Footer from './components/footer';
import { getAnonymousUserId } from './utils/anonymousUser';
import CollectionIntel from './components/collectionIntel';
import ScrollToTop from './components/ScrollToTop';
import DialogHost from './components/dialog';
import DocumentTitle from './components/documentTitle';
import Search from './components/search';
import NotFound from './components/notFound';
import SearchQuality from './components/searchQuality';

/** Moves focus to the page content without changing the address */
const skipToContent = (event: MouseEvent<HTMLAnchorElement>) => {
  event.preventDefault();
  const content = document.getElementById('content');
  content?.focus();
  content?.scrollIntoView?.();
};

const App = () => {
  useEffect(() => {
    console.log('🚀 APP MOUNTED - Initializing user session');
    
    const token = localStorage.getItem('token');
    const userId = localStorage.getItem('id');
    
    // Check if user is authenticated
    const isAuthenticated = token &&
      token !== 'undefined' &&
      userId &&
      userId !== 'undefined';
    
    if (isAuthenticated) {
      console.log('✅ User is authenticated with ID:', userId);
      // ✅ Clear anonymous ID if it exists
      const anonymousId = localStorage.getItem('anonymousUserId');
      if (anonymousId) {
        console.log('🗑️ Removing stale anonymous ID');
        localStorage.removeItem('anonymousUserId');
      }
    } else {
      console.log('📝 No authenticated user, creating anonymous ID');
      // ✅ Only call this if NOT authenticated
      getAnonymousUserId();
    }
  }, []);

  return (
    <Provider store={store}>
      <Router>
        <ScrollToTop />
        <DocumentTitle />
        <DialogHost />
        {/* First thing a keyboard user reaches: jumps past the header menu to the page */}
        <a className="skipLink" href="#content" onClick={skipToContent}>
          Skip to content
        </a>
        <Header />
        <main id="content" tabIndex={-1}>
          <Routes>
            {/* Public Routes */}
            <Route path="/landing" element={<Landing />} />
            <Route path="/signup" element={<Signup />} />
            <Route path="/signin" element={<Signin />} />
            <Route path="/forms/createpublisher/new/:userId" element={<CreatePublisher />} />
            <Route path="/forms/:userId/createpublisher/edit/:id" element={<CreatePublisher />} />
            <Route path="/dashboard/:userId/:pubId/:publisherName/comicbooklist" element={<ComicBookList />} />
            <Route path="/forms/:userId/:pubId/:publisherName/comicbooklisttitle/new" element={<ComicBookListTitle />} />
            <Route path="/forms/:userId/:pubId/:publisherName/comicbooklisttitle/edit/:id" element={<ComicBookListTitle />} />
            <Route path="/dashboard/:userId/:pubId/:publisherName/:coboTitleId/:cbTitle/comicbooklistissues" element={<ComicBookListIssues />} />
            <Route path="/forms/:userId/:pubId/:publisherName/:coboTitleId/:cbTitle/comicbook/new" element={<ComicBook />} />
            <Route path="/forms/:userId/:pubId/:publisherName/:coboTitleId/:cbTitle/comicbook/edit/:id" element={<ComicBook />} />
            <Route path="/intel/:userId" element={<CollectionIntel />} />
            <Route path="/search/:userId" element={<Search />} />
            <Route path="/forms/emailpasswordreset" element={<EmailPasswordReset />} />
            <Route path="/forms/passwordreset/:token" element={<PasswordReset />} />

            {/* Private Routes */}
            <Route path="/" element={<PrivateRouteHandler><Home /></PrivateRouteHandler>} />
            <Route path="/dashboard/:userId" element={<Dashboard />} />
            <Route 
              path="/forms/messaging/:userId/:comicBookTitle/:comicIssue/:userSent/:username/:userEmail" 
              element={<PrivateRouteHandler><ModalMessage /></PrivateRouteHandler>} 
            />
            <Route 
              path="/forms/reply/:messageID/:userId/:comicBookTitle/:prevMessage/:userSent/:username/:userEmail" 
              element={<PrivateRouteHandler><ReplyMessage /></PrivateRouteHandler>} 
            />
            <Route path="/viewMessages/:userId" element={<PrivateRouteHandler><ViewMessages /></PrivateRouteHandler>} />
            <Route path="/sentMessages/:userId" element={<PrivateRouteHandler><SentMessages /></PrivateRouteHandler>} />
            <Route path="/forms/createpublisherProfile/new/:userId" element={<PrivateRouteHandler><CreatePublisher /></PrivateRouteHandler>} />
            <Route path="/sale/:userId" element={<PrivateRouteHandler><Sale /></PrivateRouteHandler>} />
            <Route path="/admin/search-quality" element={<PrivateRouteHandler><SearchQuality /></PrivateRouteHandler>} />
            <Route 
              path="/forms/saleform/new/:userId" 
              element={<PrivateRouteHandler><SaleForm /></PrivateRouteHandler>} 
            />
            <Route 
              path="/forms/saleform/edit/:id" 
              element={<PrivateRouteHandler><SaleForm /></PrivateRouteHandler>} 
            />
            <Route path="/wishlist/:userId" element={<PrivateRouteHandler><WishList /></PrivateRouteHandler>} />
            <Route path="/forms/wishlistform/new/:userId" element={<PrivateRouteHandler><WishListForm /></PrivateRouteHandler>} />
            <Route path="/forms/wishlistform/edit/:id" element={<PrivateRouteHandler><WishListForm /></PrivateRouteHandler>} />
            <Route path="/profile/:userId" element={<PrivateRouteHandler><Profile /></PrivateRouteHandler>} />
            <Route 
              path="/forms/profileform/edit/:id" 
              element={<PrivateRouteHandler><ProfileForm /></PrivateRouteHandler>} 
            />

            {/* Any address the app doesn't know: a helpful page instead of a blank one */}
            <Route path="*" element={<NotFound />} />
          </Routes>
        </main>
        <Footer />
      </Router>
    </Provider>
  );
};

export default App;