import * as React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import AddDataComponent from './AddDataComponent';
import { addDataCategories, addDataEntries } from '../utils/addDataCatalog';

// The url field is tested on its own (WMSServiceInput.test) - and needs a
// store, which nothing else here does.
vi.mock('./WMSServiceInput', () => ({
  default: () => <input aria-label="Add a WMS or AutoWMS service" />,
}));

describe('AddDataComponent', () => {
  it('shows every dataset, under its category', () => {
    render(<AddDataComponent handleAddData={vi.fn()} />);

    addDataCategories.forEach((category) => {
      const heading = screen.getByRole('heading', { name: category.title });
      const section = heading.closest('section');
      if (!section) {
        throw new Error(`no section for ${category.title}`);
      }
      const entries = addDataEntries.filter(
        (entry) => entry.category === category.id,
      );
      expect(within(section).getAllByRole('button')).toHaveLength(
        entries.length,
      );
    });
  });

  it('adds the layer of the card clicked', () => {
    const handleAddData = vi.fn();
    render(<AddDataComponent handleAddData={handleAddData} />);

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Add Precipitation radar (Rain and snow, in mm/h)',
      }),
    );

    expect(handleAddData).toHaveBeenCalledWith(
      expect.objectContaining({
        service: 'https://geoservices.knmi.nl/adagucserver?dataset=RADAR&',
        layer: 'RAD_NL25_PCP_CM',
      }),
    );
  });

  it('opens a whole map, previewed from all its layers', () => {
    const handleAddData = vi.fn();
    render(<AddDataComponent handleAddData={handleAddData} />);
    const card = screen.getByRole('button', {
      name: 'Open Daily mean temperature (Netherlands, by province, in RD)',
    });

    expect(
      within(card)
        .getAllByTestId('add-data-preview-layer')
        .map((image) =>
          new URL(image.getAttribute('src') ?? '').searchParams.get('LAYERS'),
        ),
    ).toEqual([
      'daily_temperature/INTER_OPER_R___TAVGD___L3__0005_prediction',
      'overlaymask',
      'countryborders',
      'provinces',
    ]);

    fireEvent.click(card);

    expect(handleAddData).toHaveBeenCalledWith(
      expect.objectContaining({
        view: expect.stringContaining('srs=EPSG%3A28992') as string,
      }),
    );
  });

  it('narrows the cards down to those matching the filter, and says so when none do', () => {
    render(<AddDataComponent handleAddData={vi.fn()} />);
    const filter = screen.getByLabelText('Filter datasets');

    fireEvent.change(filter, { target: { value: 'daily temp' } });

    expect(
      screen
        .getAllByRole('heading', { level: 4 })
        .map((heading) => heading.textContent),
    ).toEqual([
      // The whole map, first, and the layer on its own.
      'Daily mean temperature',
      'Daily mean temperature',
      'Daily maximum temperature',
      'Daily minimum temperature',
    ]);
    expect(
      screen.queryByRole('heading', { name: 'Radar' }),
    ).not.toBeInTheDocument();

    fireEvent.change(filter, { target: { value: 'volcanic ash' } });

    expect(
      screen.getByText('No datasets match "volcanic ash".'),
    ).toBeInTheDocument();
  });

  it('previews each dataset from its own service, and says so when that fails', () => {
    render(<AddDataComponent handleAddData={vi.fn()} />);
    const card = screen.getByRole('button', {
      name: 'Add Precipitation radar (Rain and snow, in mm/h)',
    });
    // Its own layer, under the borders.
    const [preview] = within(card).getAllByTestId('add-data-preview-layer');

    expect(preview.getAttribute('src')).toContain(
      'https://geoservices.knmi.nl/adagucserver?dataset=RADAR&',
    );
    expect(preview.getAttribute('src')).toContain('LAYERS=RAD_NL25_PCP_CM');
    expect(within(card).queryByText('No preview')).not.toBeInTheDocument();

    fireEvent.error(preview);

    expect(within(card).getByText('No preview')).toBeInTheDocument();
  });
});
