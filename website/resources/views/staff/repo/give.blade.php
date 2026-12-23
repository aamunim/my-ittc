{{-- Files for a class. With the page's script they go one by one, so only each has a limit. --}}
@php $kind = old('kind', ''); @endphp
<form class="give" method="post" action="{{ route('staff.repo.store', $lecture) }}" enctype="multipart/form-data" data-each="{{ route('staff.repo.subject', [$subject, 'class' => $lecture->id]) }}">@csrf
    <h3>{{ __('Add files') }}</h3>
    <label class="drop" data-for=" {{ implode(' ', array_keys(Illuminate\Support\Arr::except(App\Models\Repo\Item::KINDS, 'link'))) }}"><x-icon name="up"/><b data-names>{{ __('Drop files here, or choose them') }}</b><input type="file" name="files[]" multiple accept="{{ $accept }}"><small>{{ __('PowerPoint, PDF, Word, Excel, pictures or audio, 24 MB each. For a larger one or a video give a link.') }}</small></label>
    <div class="pair">
        <div class="field"><label for="kind">{{ __('What it is') }}</label><select id="kind" name="kind" data-kind><option value="">{{ __('Decide by the type of file') }}</option>@foreach (App\Models\Repo\Item::KINDS as $key => $name)<option value="{{ $key }}" @selected($kind === $key)>{{ __($name) }}</option>@endforeach</select></div>
        <div class="field"><label for="name">{{ __('Title (optional)') }}</label><input id="name" name="title" value="{{ old('title') }}" maxlength="200"><p class="hint">{{ __('Empty: the name of the file.') }}</p></div>
    </div>
    <div class="field" data-for="link" hidden><label for="link">{{ __('Link') }}</label><input id="link" name="link" value="{{ old('link') }}" placeholder="https://" maxlength="500"></div>
    <p class="note" data-progress role="status" hidden></p><button class="btn blue">{{ __('Add') }}</button>
</form>
