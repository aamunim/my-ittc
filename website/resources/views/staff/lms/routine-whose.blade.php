{{-- The options of "whose routine": everyone, a batch (left out when they are chips), a teacher or a room. --}}
<option value="">{{ $few ?? false ? __('By teacher or room') : __('All batches') }}</option>
@unless ($few ?? false)<optgroup label="{{ __('Batch') }}">@foreach ($batches as $b)<option value="b{{ $b->id }}" @selected($of === "b$b->id")>{{ $b->label() }}</option>@endforeach</optgroup>@endunless
<optgroup label="{{ __('Teacher') }}">@foreach ($teachers as $t)<option value="t{{ $t->id }}" @selected($of === "t$t->id")>{{ $t->t('name') }}</option>@endforeach</optgroup>
@if ($rooms->isNotEmpty())<optgroup label="{{ __('Room') }}">@foreach ($rooms as $r)<option value="r{{ $r }}" @selected($of === 'r'.mb_strtolower(trim($r)))>{{ App\Support\Local::digits($r) }}</option>@endforeach</optgroup>@endif
