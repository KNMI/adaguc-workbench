import * as React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Style } from '@opengeoweb/webmap';
import WMSStyleSelector from './WMSStyleSelector';

const makeStyle = (name: string, title: string): Style => ({
  name,
  title,
  legendURL: '',
  abstract: '',
});

const twoStyles: Style[] = [
  makeStyle('a', 'Style A'),
  makeStyle('b', 'Style B'),
];

describe('WMSStyleSelector', () => {
  it('shows the current position and total in the closed dropdown', () => {
    render(
      <WMSStyleSelector
        styleName="b"
        styles={twoStyles}
        onSelectStyle={vi.fn()}
      />,
    );

    expect(screen.getByText('(2/2) Style B')).toBeInTheDocument();
  });

  it('cycles to the next style, wrapping around at the end', () => {
    const onSelectStyle = vi.fn();
    render(
      <WMSStyleSelector
        styleName="b"
        styles={twoStyles}
        onSelectStyle={onSelectStyle}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Next style' }));

    expect(onSelectStyle).toHaveBeenCalledWith('a');
  });

  it('cycles to the previous style, wrapping around at the start', () => {
    const onSelectStyle = vi.fn();
    render(
      <WMSStyleSelector
        styleName="a"
        styles={twoStyles}
        onSelectStyle={onSelectStyle}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Previous style' }));

    // Regression guard: this used to pick an extra "default" entry after
    // the layer's own styles - one the store doesn't accept, and replaces
    // with the first style again, so the button seemed to do nothing.
    expect(onSelectStyle).toHaveBeenCalledWith('b');
  });

  it('only offers the layer its own styles', () => {
    render(
      <WMSStyleSelector
        styleName="a"
        styles={twoStyles}
        onSelectStyle={vi.fn()}
      />,
    );

    fireEvent.mouseDown(screen.getByRole('combobox'));

    expect(
      screen.getAllByRole('option').map((option) => option.textContent),
    ).toEqual(['Style A - a', 'Style B - b']);
  });

  it('shows "default", with the cycle buttons disabled, for a layer without styles', () => {
    render(
      <WMSStyleSelector
        styleName="default"
        styles={[]}
        onSelectStyle={vi.fn()}
      />,
    );

    expect(screen.getByText('(1/1) default')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Previous style' }),
    ).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next style' })).toBeDisabled();
  });

  it('filters the open list by what is typed at its top, and starts unfiltered each time it opens', async () => {
    const onSelectStyle = vi.fn();
    render(
      <WMSStyleSelector
        styleName="a"
        styles={[
          makeStyle('temperature_shaded', 'Filled contours'),
          makeStyle('temperature_wow_shaded', 'Filled contours (WOW)'),
          makeStyle('a', 'Lines'),
        ]}
        onSelectStyle={onSelectStyle}
      />,
    );

    fireEvent.mouseDown(screen.getByRole('combobox'));
    const filter = screen.getByLabelText('Filter styles');
    expect(filter).toHaveFocus();
    expect(screen.getAllByRole('option')).toHaveLength(3);

    fireEvent.change(filter, { target: { value: 'wow' } });

    expect(
      screen.getAllByRole('option').map((option) => option.textContent),
    ).toEqual(['Filled contours (WOW) - temperature_wow_shaded']);

    fireEvent.click(screen.getByRole('option'));
    expect(onSelectStyle).toHaveBeenCalledWith('temperature_wow_shaded');

    // Gone from the page, not just hidden: while the menu's closing
    // transition runs, its (filtered) field is still there.
    await waitFor(() => {
      expect(screen.queryByLabelText('Filter styles')).not.toBeInTheDocument();
    });
    fireEvent.mouseDown(screen.getByRole('combobox'));
    expect(screen.getByLabelText('Filter styles')).toHaveValue('');
    expect(screen.getAllByRole('option')).toHaveLength(3);
  });
});
