import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import './i18n/index.js';
import { Splash } from './screens/Splash.js';

describe('Splash', () => {
  it('affiche la marque', () => {
    render(<Splash />);
    expect(screen.getByRole('heading', { name: 'BAZILA' })).toBeTruthy();
  });
});
