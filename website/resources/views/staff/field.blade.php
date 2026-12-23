@php $value = old($name, $value); $id = "f-$name"; if (isset($language)) $label .= " ($language)"; @endphp
<div class="field">
    @if ($type === 'check')
        <input type="hidden" name="{{ $name }}" value="0">
        <label class="check"><input type="checkbox" name="{{ $name }}" value="1" @checked($value)> {{ $label }}</label>
    @else
        @if (in_array($type, ['choice', 'rows', 'pick']))<b class="name" id="{{ $id }}">{{ $label }}</b>@else<label for="{{ $id }}">{{ $label }}</label>@endif
        @switch($type)
            @case('area')
                <textarea id="{{ $id }}" name="{{ $name }}" rows="3">{{ $value }}</textarea>
                @break
            @case('rich')
                <input type="hidden" id="{{ $id }}-text" name="{{ $name }}" value="{{ $value }}">
                <trix-editor id="{{ $id }}" input="{{ $id }}-text" class="prose" data-upload="{{ route('staff.upload') }}" aria-label="{{ $label }}"></trix-editor>
                <p class="hint">{{ __('You can paste from Word. Press the clip in the toolbar to add a picture or PDF.') }}</p>
                @break
            @case('image')
            @case('pdf')
                @if ($current = $record->$name ?? ($type === 'image' && ! isset($record) ? $site->get($name) : null))
                    <div class="now">
                        @if ($type === 'image')<img src="{{ App\Support\Media::url($current) }}" alt="{{ __('The picture now') }}">@else<a href="{{ App\Support\Media::url($current) }}" target="_blank" rel="noopener">{{ __('See the PDF now in use') }}</a>@endif
                        <label class="check"><input type="checkbox" name="{{ $name }}_remove" value="1"> {{ __('Remove') }}</label>
                    </div>
                @endif
                <input id="{{ $id }}" type="file" name="{{ $name }}" accept="{{ $type === 'image' ? 'image/jpeg,image/png,image/webp' : 'application/pdf' }}">
                <input type="hidden" name="{{ $name }}_pick" value="{{ old("{$name}_pick") }}" data-base="{{ App\Support\Media::url('') }}">
                <div class="chosen" data-chosen hidden></div>
                <p class="row tools">
                    <button type="button" class="btn line small" data-library="{{ $type }}">{{ __('Choose from the library') }}</button>
                    @if ($type === 'image')<button type="button" class="btn line small" data-crop hidden>{{ __('Crop or rotate') }}</button>@endif
                </p>
                @break
            @case('choice')
                <div class="choices" role="radiogroup" aria-labelledby="{{ $id }}">
                    @foreach ($fields[$name]['of'] as $key => $o)
                        <label><input type="radio" name="{{ $name }}" value="{{ $key }}" @checked((string) $value === (string) $key)>@isset($o[1])<svg viewBox="0 0 60 36" aria-hidden="true"><path d="{{ $o[1] }}"/></svg>@endisset{{ __($o[0]) }}</label>
                    @endforeach
                </div>
                @break
            @case('rows')
                @include('staff.rows', ['of' => $fields[$name]['of']])
                @break
            @case('pick')
                @include('staff.pick', ['kind' => $fields[$name]['kind']])
                @break
            @case('range')
                <input id="{{ $id }}" type="range" min="0" max="100" step="5" name="{{ $name }}" value="{{ $value }}">
                @break
            @case('menu')
                <select id="{{ $id }}" name="{{ $name }}">
                    <option value="">{{ __('Not in the menu, opens by link only') }}</option>
                    @foreach (config('site.menu') as $key => $group)<option value="{{ $key }}" @selected($value === $key)>{{ App\Support\Site::label($group) }}</option>@endforeach
                </select>
                @break
            @case('topic')
                <select id="{{ $id }}" name="{{ $name }}">
                    <option value="">{{ __('Nothing chosen') }}</option>
                    @foreach ($topics as $key => $of)<option value="{{ $key }}" @selected((string) old($name, $record->categoryKey()) === (string) $key)>{{ App\Support\Local::pick($of[1], $of[0]) }}</option>@endforeach
                </select>
                <p class="hint"><a href="{{ route('staff.section', 'kinds') }}">{{ __('Change the kinds of notices') }}</a></p>
                @break
            @case('files')
                @foreach ($record->$name ?? [] as $paper)
                    @php $was = "{$name}_was[".basename($paper['path'], '.pdf').']'; @endphp
                    <div class="paperrow">
                        <input name="{{ $was }}[name]" value="{{ $paper['name'] }}" maxlength="120" aria-label="{{ __('Name of the file') }}">
                        <a class="link" href="{{ App\Support\Media::url($paper['path']) }}" target="_blank" rel="noopener">{{ __('Open') }}</a>
                        <label class="check"><input type="checkbox" name="{{ $was }}[drop]" value="1"> {{ __('Remove') }}</label>
                    </div>
                @endforeach
                <input id="{{ $id }}" type="file" name="{{ $name }}[]" multiple accept="application/pdf">
                @break
            @case('category')
                <input id="{{ $id }}" name="{{ $name }}" value="{{ $value }}" list="{{ $id }}-list" autocomplete="off">
                <datalist id="{{ $id }}-list">@foreach ($categories[$name] as $c)<option value="{{ $c }}">@endforeach</datalist>
                @break
            @case('date')
                <input id="{{ $id }}" type="date" name="{{ $name }}" value="{{ $value instanceof DateTimeInterface ? $value->format('Y-m-d') : $value }}">
                @break
            @case('phone')
                <input id="{{ $id }}" type="tel" name="{{ $name }}" value="{{ $value }}">
                @break
            @default
                <input id="{{ $id }}" type="{{ ['number' => 'number', 'count' => 'number', 'seconds' => 'number', 'email' => 'email', 'url' => 'url'][$type] ?? 'text' }}" @if ($type === 'count') min="1" max="12" @elseif ($type === 'seconds') min="3" max="30" @endif name="{{ $name }}" value="{{ $value }}">
        @endswitch
    @endif
</div>
