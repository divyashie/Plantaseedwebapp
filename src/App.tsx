import React, { lazy } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Analytics } from '@vercel/analytics/react';
import { CartProvider } from './site/cart';
import Layout from './site/Layout';
import Home from './site/pages/Home';
import './site/site.css';

// every page but the home page is downloaded only when it's opened
const Shop = lazy(() => import('./site/pages/Shop'));
const PlantPage = lazy(() => import('./site/pages/PlantPage'));
const GardenPage = lazy(() => import('./site/pages/GardenPage'));
const Learn = lazy(() => import('./site/pages/Learn'));
const MusicPage = lazy(() => import('./site/pages/MusicPage'));
const GalleryPage = lazy(() => import('./site/pages/GalleryPage'));
const About = lazy(() => import('./site/pages/About'));
const Contact = lazy(() => import('./site/pages/Contact'));
const NotFound = lazy(() => import('./site/pages/NotFound'));

export default function App() {
  return (
    <BrowserRouter>
      <CartProvider>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Home />} />
            <Route path="plants" element={<Shop />} />
            <Route path="plants/:slug" element={<PlantPage />} />
            <Route path="garden" element={<GardenPage />} />
            <Route path="learn" element={<Learn />} />
            <Route path="music" element={<MusicPage />} />
            <Route path="gallery" element={<GalleryPage />} />
            <Route path="about" element={<About />} />
            <Route path="contact" element={<Contact />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </CartProvider>
      <Analytics />
    </BrowserRouter>
  );
}
