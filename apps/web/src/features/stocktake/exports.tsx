import { Button } from 'antd';
import { stocktakeCopy, type PublicStocktake } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { spacing } from '../../theme/design-tokens';
import { useStocktakeExport } from './use-export';

export function StocktakeExports({ take }: { take: PublicStocktake }) {
  const { mutate: download, isPending, error } = useStocktakeExport();
  if (take.inventoryLayer === 'bucket')
    return (
      <span
        data-testid="stocktake-bucket-export"
        style={{ display: 'inline-flex', gap: spacing[8], alignItems: 'center' }}
      >
        <Button disabled>{stocktakeCopy.exportBlank}</Button>
        <Button disabled>{stocktakeCopy.exportResult}</Button>
        <span>{stocktakeCopy.bucketExportUnsupported}</span>
      </span>
    );
  return (
    <>
      {(['blank', 'result'] as const).map((kind) => (
        <Button key={kind} disabled={isPending} onClick={() => download({ id: take.id, number: take.number, kind })}>
          {kind === 'blank' ? stocktakeCopy.exportBlank : stocktakeCopy.exportResult}
        </Button>
      ))}
      {error && <RequestError type="error" error={error} />}
    </>
  );
}
