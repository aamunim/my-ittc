{{-- A list of any length, see App\Support\Rows. home.js draws its rows from the template and keeps them in the hidden field. $of, $name, $value. --}}
@php use App\Support\Rows; @endphp
<div class="lines" data-rows data-most="{{ Rows::MOST }}">
    <input type="hidden" name="{{ $name }}" value="{{ $value }}">
    <ol></ol>
    <template><li>
        <div class="line-top"><b data-number></b>
            <button type="button" class="btn line small" data-by="-1" aria-label="{{ __('Move up') }}"><x-icon name="up"/></button>
            <button type="button" class="btn line small" data-by="1" aria-label="{{ __('Move down') }}"><x-icon name="turned"/></button>
            <button type="button" class="link danger" data-out>{{ __('Remove') }}</button>
        </div>
        @foreach ($of as $key => $f)
            @switch($f[1])
                @case('pair')
                @case('long')
                    <div class="pair">@foreach (["{$key}_en" => __('English'), $key => __('Bangla')] as $one => $language)<label class="fld"><span>{{ __($f[0]) }} ({{ $language }})</span>@if ($f[1] === 'long')<textarea rows="2" data-of="{{ $one }}" maxlength="1000"></textarea>@else<input data-of="{{ $one }}" maxlength="200">@endif</label>@endforeach</div>
                    @break
                @case('choice')
                    <label class="fld"><span>{{ __($f[0]) }}</span><select data-of="{{ $key }}">@foreach ($f['of'] as $answer => $said)<option value="{{ $answer }}">{{ __($said) }}</option>@endforeach</select></label>
                    @break
                @case('icon')
                    <details class="fld icons" data-of="{{ $key }}"><summary><span>{{ __($f[0]) }}</span> <i></i></summary>
                        <div><button type="button" data-icon="">{{ __('None') }}</button>@foreach (Rows::ICONS as $icon)<button type="button" data-icon="{{ $icon }}" aria-label="{{ $icon }}"><x-icon :name="$icon"/></button>@endforeach</div>
                    </details>
                    @break
                @case('image')
                    <div class="fld" data-of="{{ $key }}" data-base="{{ App\Support\Media::url('') }}"><span>{{ __($f[0]) }}</span><div class="chosen" hidden><img alt=""><button type="button" class="link" data-none>{{ __('Remove') }}</button></div><button type="button" class="btn line small" data-choose>{{ __('Choose from the library') }}</button></div>
                    @break
                @default
                    <label class="fld"><span>{{ __($f[0]) }}</span><input data-of="{{ $key }}" @if ($f[1] === 'amount') inputmode="numeric" maxlength="10" @elseif (in_array($f[1], ['phone', 'whatsapp'])) type="tel" maxlength="20" @else maxlength="500" @endif></label>
            @endswitch
        @endforeach
    </li></template>
    <button type="button" class="btn line" data-more>{{ __('Add one more') }}</button>
</div>
